// Przetwarzanie pobranych obiektów na dane do CAD (czyste funkcje, bez sieci)

import { clipBoundary, clipLine, clipPolygon, type Rect } from './clip';
import { labelPoint } from './dxf';
import type { ClippedArea, ElevationGrid, Feature, NamedPoint, Polygon, StreetLine, TerrainMesh, XY } from './types';

// ---------------------------------------------------------------------------
// Pokrycie terenu (BDOT10k przez INSPIRE Land Cover) – klasy wg wartości z listy kodowej
// ---------------------------------------------------------------------------

export const LANDCOVER_CLASSES = ['ZABUDOWA', 'KOMUNIKACJA', 'PLACE', 'ZIELEN', 'LASY', 'WODY', 'UPRAWY', 'INNE'] as const;
export type LandcoverClass = (typeof LANDCOVER_CLASSES)[number];

export function landcoverClass(f: Feature): LandcoverClass {
	const code = `${f.props.HREFS || ''},${f.id}`;
	if (/Housing|industr|building|builtUp|commercial|PTZB/i.test(code)) return 'ZABUDOWA';
	if (/road|rail|airport|transport|PTKM/i.test(code)) return 'KOMUNIKACJA';
	if (/square|PTPL/i.test(code)) return 'PLACE';
	if (/water|sea|river|lake|PTWP/i.test(code)) return 'WODY';
	if (/forest|wood|PTLZ/i.test(code)) return 'LASY';
	if (/grass|shrub|bush|heath|meadow|green|PTTR|PTRK/i.test(code)) return 'ZIELEN';
	if (/arable|crop|orchard|garden|plantation|vineyard|PTUT/i.test(code)) return 'UPRAWY';
	return 'INNE';
}

// ---------------------------------------------------------------------------
// Obszary przycięte do ramki
// ---------------------------------------------------------------------------

function area(poly: Polygon): number {
	const r = poly[0];
	let a = 0;
	for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
	return Math.abs(a / 2);
}

/** Obiekt poligonowy → wnętrze i granica przycięte do ramki; null gdy poza ramką */
export function toClippedArea(f: Feature, kind: string, name: string, rect: Rect): ClippedArea | null {
	const polygons = f.polygons.map((p) => clipPolygon(p, rect)).filter((p): p is Polygon => !!p);
	if (!polygons.length) return null;
	const boundary = f.polygons.flatMap((p) => clipBoundary(p, rect));
	const biggest = polygons.reduce((m, p) => (area(p) > area(m) ? p : m));
	return { kind, name, polygons, boundary, label: labelPoint(biggest) };
}

// ---------------------------------------------------------------------------
// Ulice (PRG): osie przycięte do ramki, nazwa w skróconej formie
// ---------------------------------------------------------------------------

export function shortStreetName(name: string): string {
	return name
		.replace(/^ulica\s+/i, 'ul. ')
		.replace(/^aleja\s+/i, 'al. ')
		.replace(/^plac\s+/i, 'pl. ')
		.replace(/^osiedle\s+/i, 'os. ')
		.trim();
}

export function toStreets(features: Feature[], rect: Rect): StreetLine[] {
	const byName = new Map<string, StreetLine>();
	for (const f of features) {
		const parts = f.lines.flatMap((l) => clipLine(l, rect));
		if (!parts.length) continue;
		const name = shortStreetName(f.props.NAZWA_ULICY || f.props.NAZWA || '');
		const s = byName.get(name) ?? byName.set(name, { name, parts: [] }).get(name)!;
		s.parts.push(...parts);
	}
	return [...byName.values()];
}

// ---------------------------------------------------------------------------
// Przyroda (GDOŚ)
// ---------------------------------------------------------------------------

/** Warstwy GDOŚ: nazwa typu WFS → rodzaj w CAD */
export const NATURE_TYPES: Record<string, string> = {
	'GDOS:ParkiNarodowe': 'PARK_NARODOWY',
	'GDOS:Rezerwaty': 'REZERWAT',
	'GDOS:ParkiKrajobrazowe': 'PARK_KRAJOBRAZOWY',
	'GDOS:ObszaryChronionegoKrajobrazu': 'OCHK',
	'GDOS:ObszarySpecjalnejOchrony': 'NATURA2000',
	'GDOS:SpecjalneObszaryOchrony': 'NATURA2000',
	'GDOS:UzytkiEkologiczne': 'UZYTEK_EKOLOGICZNY',
	'GDOS:ZespolyPrzyrodniczoKrajobrazowe': 'ZESPOL_PK',
	'GDOS:StanowiskaDokumentacyjne': 'STANOWISKO_DOK',
	'GDOS:PomnikiPrzyrodyPowierzchniowe': 'POMNIK_PRZYRODY',
	'GDOS:PomnikiPrzyrodyPunktowe': 'POMNIK_PRZYRODY'
};

const NATURE_PREFIX: Record<string, string> = {
	PARK_NARODOWY: 'PN',
	REZERWAT: 'rez.',
	PARK_KRAJOBRAZOWY: 'PK',
	OCHK: 'OChK',
	NATURA2000: 'N2000',
	UZYTEK_EKOLOGICZNY: 'użytek ekol.',
	ZESPOL_PK: 'ZPK',
	STANOWISKO_DOK: 'stan. dok.',
	POMNIK_PRZYRODY: 'pomnik przyrody'
};

export function natureName(kind: string, p: Record<string, string>): string {
	if (kind === 'POMNIK_PRZYRODY') {
		const what = p.gatunek || p.obiekt || p.nazwa || '';
		return what ? `pomnik przyrody: ${what.replace(/\s*-\s*[A-Z][a-z]+ [a-z]+.*$/, '')}` : 'pomnik przyrody';
	}
	const name = p.nazwa || '';
	const code = kind === 'NATURA2000' && p.kod ? ` ${p.kod}` : '';
	return `${NATURE_PREFIX[kind] ?? ''} ${name}${code}`.trim();
}

export function toNaturePoints(features: Feature[], kind: string): NamedPoint[] {
	return features.flatMap((f) => f.points.map((point) => ({ kind, name: natureName(kind, f.props), point })));
}

// ---------------------------------------------------------------------------
// Teren 3D z siatki NMT
// ---------------------------------------------------------------------------

/**
 * Wysokość z siatki w punkcie (najbliższa komórka); NaN poza siatką.
 * clamp – punkt poza siatką przyciągany do najbliższej krawędzi (budynki wystające poza ramkę).
 */
export function sampleGrid(g: ElevationGrid, x: number, y: number, clamp = false): number {
	let c = Math.floor((x - g.xll) / g.cellsize);
	let r = g.nrows - 1 - Math.floor((y - g.yll) / g.cellsize);
	if (clamp) {
		c = Math.min(g.ncols - 1, Math.max(0, c));
		r = Math.min(g.nrows - 1, Math.max(0, r));
	}
	if (c < 0 || r < 0 || c >= g.ncols || r >= g.nrows) return NaN;
	const v = g.values[r * g.ncols + c];
	return g.nodata !== null && v === g.nodata ? NaN : v;
}

/** Mediana wysokości siatki (rzędna zapasowa) */
export function gridMedian(g: ElevationGrid): number {
	const v = Array.from(g.values).filter((z) => Number.isFinite(z) && (g.nodata === null || z !== g.nodata));
	if (!v.length) return 0;
	v.sort((a, b) => a - b);
	return v[Math.floor(v.length / 2)];
}

/** Siatka 3D (maks. ok. maxQuads czworokątów) przeliczona do układu docelowego */
export function terrainMesh(g: ElevationGrid, to: (p: XY) => XY, maxQuads = 40_000): TerrainMesh {
	const step = Math.max(1, Math.ceil(Math.sqrt((g.ncols * g.nrows) / maxQuads)));
	const cols = Math.floor((g.ncols - 1) / step) + 1;
	const rows = Math.floor((g.nrows - 1) / step) + 1;
	const xyz = new Float64Array(rows * cols * 3);
	for (let i = 0; i < rows; i++) {
		const r = i * step;
		const y = g.yll + (g.nrows - r - 0.5) * g.cellsize;
		for (let j = 0; j < cols; j++) {
			const c = j * step;
			const v = g.values[r * g.ncols + c];
			const z = g.nodata !== null && v === g.nodata ? NaN : v;
			const [px, py] = to([g.xll + (c + 0.5) * g.cellsize, y]);
			const k = (i * cols + j) * 3;
			xyz[k] = px;
			xyz[k + 1] = py;
			xyz[k + 2] = z;
		}
	}
	return { rows, cols, xyz };
}
