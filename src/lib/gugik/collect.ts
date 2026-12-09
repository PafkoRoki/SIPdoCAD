// Pobieranie danych z usług GUGiK i GDOŚ – w przeglądarce (Web Worker); usługi bez CORS przez proxy (net.ts)

import { parseWfs } from '$lib/gugik/gml';
import { getText, viaProxy } from '$lib/gugik/net';
import { boundsToExtent, PL1992, resolveCrs, transformer } from '$lib/gugik/crs';
import { sheetLayout } from '$lib/gugik/sheet';
import type { Rect } from '$lib/gugik/clip';
import { autoInterval, contourGrid, gridStats, parseAsciiGrid, simplify } from '$lib/gugik/contours';
import { labelPoint } from '$lib/gugik/dxf';
import {
	landcoverClass,
	NATURE_TYPES,
	natureName,
	gridMedian,
	sampleGrid,
	terrainMesh,
	toClippedArea,
	toNaturePoints,
	toStreets
} from '$lib/gugik/derive';
import type {
	Bounds,
	ClippedArea,
	CollectedData,
	ContourLine,
	ElevationGrid,
	ExportOptions,
	Feature,
	NamedPoint,
	Polygon,
	XY
} from '$lib/gugik/types';
import type * as GJ from 'geojson';

export const SERVICES = {
	egib: 'https://mapy.geoportal.gov.pl/wss/service/PZGIK/EGIB/WFS/UslugaZbiorcza',
	prg: 'https://mapy.geoportal.gov.pl/wss/ext/wfs/KrajowaIntegracjaNumeracjiAdresowej',
	nmt: 'https://mapy.geoportal.gov.pl/wss/service/PZGIK/NMT/GRID1/WCS/DigitalTerrainModel',
	prgGranice: 'https://mapy.geoportal.gov.pl/wss/service/PZGIK/PRG/WFS/AdministrativeBoundaries',
	pokrycie: 'http://mapy.geoportal.gov.pl/wss/service/wfsLCV/guest',
	gdos: 'https://sdi.gdos.gov.pl/wfs',
	uldk: 'https://uldk.gugik.gov.pl/',
	uug: 'https://services.gugik.gov.pl/uug/'
};

const PAGE = 1000;
const MAX_PER_LAYER = 20_000;
const TIMEOUT = 90_000;


/** Wszystkie obiekty warstwy WFS z prostokąta (stronicowanie, usuwanie duplikatów) */
export async function fetchWfs(
	service: string,
	typeName: string,
	b: Bounds,
	epsg: number,
	warnings: string[],
	label: string,
	/** false – usługa nie obsługuje stronicowania (np. GeoServer GDOŚ bez klucza sortowania) */
	paging = true
): Promise<Feature[]> {
	const out: Feature[] = [];
	const seen = new Set<string>();
	for (let start = 0; ; start += PAGE) {
		const q = new URLSearchParams({
			SERVICE: 'WFS',
			VERSION: '2.0.0',
			REQUEST: 'GetFeature',
			TYPENAMES: typeName,
			COUNT: String(paging ? PAGE : MAX_PER_LAYER),
			...(paging ? { STARTINDEX: String(start) } : {}),
			SRSNAME: `urn:ogc:def:crs:EPSG::${epsg}`,
			// WGS84 w notacji URN: szerokość, długość
			BBOX: `${b.south},${b.west},${b.north},${b.east},urn:ogc:def:crs:EPSG::4326`
		});
		const page = parseWfs(await getText(`${service}?${q}`));
		if (page.exception) throw new Error(`${label}: ${page.exception}`);
		for (const f of page.features) {
			const key = f.id || JSON.stringify(f.polygons[0]?.[0]?.[0] ?? f.points[0]);
			if (seen.has(key)) continue;
			seen.add(key);
			out.push(f);
		}
		if (!paging || !page.hasNext || page.numberReturned < PAGE) break;
		if (start + PAGE >= MAX_PER_LAYER) {
			warnings.push(`${label}: osiągnięto limit ${MAX_PER_LAYER} obiektów – zmniejsz obszar.`);
			break;
		}
	}
	return out;
}

/** Rozdzielczość NMT dobrana do wielkości obszaru (maks. ok. 1,5 mln komórek) */
export function nmtCellSize(widthM: number, heightM: number): number {
	const cells = widthM * heightM;
	return Math.max(1, Math.ceil(Math.sqrt(cells / 1_500_000)));
}

/** Bok kafla NMT w komórkach – usługa WCS jest wolna, więc pobieramy równolegle mniejsze kafle */
const NMT_TILE_CELLS = 400;
const NMT_CONCURRENCY = 6;
const NMT_TIMEOUT = 180_000;

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
	const out: R[] = new Array(items.length);
	let next = 0;
	const worker = async () => {
		while (next < items.length) {
			const i = next++;
			out[i] = await fn(items[i]);
		}
	};
	await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
	return out;
}

/** Siatka NMT (PL-EVRF2007-NH) w układzie PL-1992 dla prostokąta WGS84 – sklejona z kafli */
export async function fetchNmt(b: Bounds): Promise<ElevationGrid> {
	const [e0, n0, e1, n1] = boundsToExtent(b, PL1992);
	const cell = nmtCellSize(e1 - e0, n1 - n0);
	// Siatka wyrównana do wielokrotności komórki
	const x0 = Math.floor(e0 / cell) * cell;
	const y0 = Math.floor(n0 / cell) * cell;
	const ncols = Math.ceil((e1 - x0) / cell);
	const nrows = Math.ceil((n1 - y0) / cell);
	const step = NMT_TILE_CELLS * cell;

	const tiles: [number, number, number, number][] = [];
	for (let x = x0; x < x0 + ncols * cell; x += step)
		for (let y = y0; y < y0 + nrows * cell; y += step)
			tiles.push([x, y, Math.min(x + step, x0 + ncols * cell), Math.min(y + step, y0 + nrows * cell)]);

	const q = new URLSearchParams({
		SERVICE: 'WCS',
		VERSION: '2.0.1',
		REQUEST: 'GetCoverage',
		COVERAGEID: 'DTM_PL-EVRF2007-NH',
		FORMAT: 'image/x-aaigrid'
	});
	const parts = await mapLimit(tiles, NMT_CONCURRENCY, async ([tx0, ty0, tx1, ty1]) => {
		// Usługa przyjmuje x = wschód, y = północ
		let url = `${SERVICES.nmt}?${q}&SUBSET=x(${tx0},${tx1})&SUBSET=y(${ty0},${ty1})`;
		if (cell > 1) url += `&SCALEFACTOR=${(1 / cell).toFixed(6)}`;
		const res = await fetch(viaProxy(url), { signal: AbortSignal.timeout(NMT_TIMEOUT) });
		if (!res.ok) throw new Error(`NMT: HTTP ${res.status}`);
		return parseAsciiGrid(await res.text());
	});

	// Mozaika: wartości z kafli wstawiane wg ich narożników; puste miejsca = NaN
	const values = new Float32Array(ncols * nrows).fill(NaN);
	const top = y0 + nrows * cell;
	for (const t of parts) {
		const colOff = Math.round((t.xll - x0) / cell);
		const rowOff = Math.round((top - (t.yll + t.nrows * t.cellsize)) / cell);
		for (let r = 0; r < t.nrows; r++) {
			const gr = r + rowOff;
			if (gr < 0 || gr >= nrows) continue;
			for (let c = 0; c < t.ncols; c++) {
				const gc = c + colOff;
				if (gc < 0 || gc >= ncols) continue;
				const v = t.values[r * t.ncols + c];
				values[gr * ncols + gc] = t.nodata !== null && v === t.nodata ? NaN : v;
			}
		}
	}
	return { ncols, nrows, xll: x0, yll: y0, cellsize: cell, nodata: null, values };
}

/** Zbiera wszystkie wybrane warstwy w układzie docelowym */
export async function collect(opts: ExportOptions): Promise<CollectedData> {
	const b = opts.bounds;
	const crs = resolveCrs(opts.crs, (b.west + b.east) / 2);
	const warnings: string[] = [];
	const want = new Set(opts.layers);
	// Arkusz: dokładne pole rysunku w układzie płaskim, ze środkiem w środku zaznaczenia
	const toTarget = transformer('EPSG:4326', crs.proj4);
	const centerLL: XY = [(b.west + b.east) / 2, (b.south + b.north) / 2];
	const sheet = opts.sheet ? sheetLayout(toTarget(centerLL), opts.sheet, opts.scale) : null;
	const selectedParcel = projectParcel(opts.selectedParcel, toTarget);
	const rect: Rect = sheet ? sheet.drawing : boundsToExtent(b, crs.proj4);
	// Zbieżność południków: kierunek północy geograficznej względem osi Y siatki
	const c0 = toTarget(centerLL);
	const c1 = toTarget([centerLL[0], centerLL[1] + 0.01]);
	const northRotation = (-Math.atan2(c1[0] - c0[0], c1[1] - c0[1]) * 180) / Math.PI;
	const none = Promise.resolve([] as Feature[]);
	const wfs = (on: boolean, url: string, type: string, label: string, epsg = crs.epsg) =>
		on ? fetchWfs(url, type, b, epsg, warnings, label) : none;
	// Usługa się nie powiodła → pusta warstwa i ostrzeżenie zamiast błędu całego eksportu (warstwy dodatkowe)
	const soft = (p: Promise<Feature[]>, label: string) =>
		p.catch((e) => {
			warnings.push(`${label}: usługa nie odpowiedziała (${(e as Error).message}) – warstwa pominięta.`);
			return [] as Feature[];
		});

	const natureTypes = Object.keys(NATURE_TYPES);
	const [parcels, buildings, addresses, streetsRaw, obreby, gminy, landRaw, natureRaw, grid] = await Promise.all([
		wfs(want.has('dzialki'), SERVICES.egib, 'ms:dzialki', 'Działki'),
		wfs(want.has('budynki'), SERVICES.egib, 'ms:budynki', 'Budynki'),
		wfs(want.has('adresy'), SERVICES.prg, 'adresyUlice:A07_Punkty_adresowe', 'Adresy'),
		soft(wfs(want.has('ulice'), SERVICES.prg, 'adresyUlice:A08_Ulice', 'Ulice'), 'Ulice'),
		soft(wfs(want.has('obreby'), SERVICES.prgGranice, 'ms:A06_Granice_obrebow_ewidencyjnych', 'Obręby'), 'Obręby'),
		soft(wfs(want.has('obreby'), SERVICES.prgGranice, 'ms:A03_Granice_gmin', 'Gminy'), 'Gminy'),
		soft(wfs(want.has('pokrycie'), SERVICES.pokrycie, 'lcv:LandCoverUnit', 'Pokrycie terenu'), 'Pokrycie terenu'),
		want.has('przyroda')
			? mapLimit(natureTypes, 4, (t) =>
					soft(fetchWfs(SERVICES.gdos, t, b, 2180, warnings, 'Przyroda (GDOŚ)', false), 'Przyroda (GDOŚ)')
				)
			: Promise.resolve([] as Feature[][]),
		want.has('warstwice') || want.has('teren3d') ? fetchNmt(b) : Promise.resolve(null)
	]);

	// --- Warstwice ---
	let contours: ContourLine[] = [];
	let interval = 0;
	const fromPl1992 = transformer(PL1992, crs.proj4);
	if (grid && want.has('warstwice')) {
		const { min, max } = gridStats(grid);
		interval = opts.contourInterval > 0 ? opts.contourInterval : autoInterval(min, max);
		if ((max - min) / interval > 400) {
			warnings.push(`Cięcie ${interval} m daje zbyt wiele warstwic – użyto automatycznego.`);
			interval = autoInterval(min, max);
		}
		// Pomijamy drobne pętle i odcinki (szum NMT, np. krawężniki, studzienki)
		const minLength = Math.max(6, grid.cellsize * 6);
		const length = (pts: XY[]) =>
			pts.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
		contours = contourGrid(grid, interval)
			.filter((c) => length(c.points) >= minLength)
			.map((c) => ({ level: c.level, points: simplify(c.points, grid.cellsize * 0.2).map(fromPl1992) }))
			.filter((c) => c.points.length >= 2);
	}
	if (grid && grid.cellsize > 1) warnings.push(`NMT pobrano w rozdzielczości ${grid.cellsize} m (duży obszar).`);

	// --- Teren 3D i rzędne pod budynkami ---
	const terrain = grid && want.has('teren3d') ? terrainMesh(grid, fromPl1992) : null;
	let buildingBase: number[] | null = null;
	if (grid && opts.buildings3d && buildings.length) {
		const toPl1992 = transformer(crs.proj4, PL1992);
		const fallback = gridMedian(grid);
		buildingBase = buildings.map((f) => {
			const largest = f.polygons.reduce((m, p) => (p[0].length > m[0].length ? p : m));
			const [x, y] = toPl1992(labelPoint(largest));
			// budynek wystający poza ramkę – najbliższy punkt siatki, a gdy brak danych – mediana terenu
			const z = sampleGrid(grid, x, y, true);
			return Number.isFinite(z) ? z : fallback;
		});
	}

	// --- Ulice, granice, pokrycie terenu (przycięte do ramki) ---
	const streets = toStreets(streetsRaw, rect);
	const districts = [
		...obreby.map((f) => toClippedArea(f, 'OBREB', `obr. ${f.props.JPT_NAZWA_ || ''}`.trim(), rect)),
		...gminy.map((f) => toClippedArea(f, 'GMINA', `gm. ${f.props.JPT_NAZWA_ || ''}`.trim(), rect))
	].filter((a): a is ClippedArea => !!a);
	const landcover = landRaw
		.map((f) => toClippedArea(f, landcoverClass(f), '', rect))
		.filter((a): a is ClippedArea => !!a);

	// --- Przyroda: GDOŚ podaje tylko PL-1992 → przeliczenie do układu docelowego ---
	const nature: ClippedArea[] = [];
	const monuments: NamedPoint[] = [];
	const reproject = (f: Feature): Feature => ({
		...f,
		polygons: f.polygons.map((p) => p.map((r) => r.map(fromPl1992))),
		lines: f.lines.map((l) => l.map(fromPl1992)),
		points: f.points.map(fromPl1992)
	});
	natureRaw.forEach((list, i) => {
		const kind = NATURE_TYPES[natureTypes[i]];
		for (const f0 of list) {
			const f = reproject(f0);
			if (f.points.length) monuments.push(...toNaturePoints([f], kind));
			const a = f.polygons.length ? toClippedArea(f, kind, natureName(kind, f.props), rect) : null;
			if (a) nature.push(a);
		}
	});

	if (want.has('dzialki') && !parcels.length)
		warnings.push('Brak działek – powiat może nie być podłączony do usługi zbiorczej EGiB.');
	if (want.has('budynki') && !buildings.length)
		warnings.push('Brak budynków – powiat może nie udostępniać budynków w usłudze EGiB.');
	if (want.has('pokrycie') && landcover.length)
		warnings.push('Pokrycie terenu pochodzi z BDOT10k udostępnionego w INSPIRE (stan na 2020 r.).');

	return {
		epsg: crs.epsg,
		crsName: crs.name,
		extent: rect,
		parcels,
		buildings,
		addresses,
		contours,
		contourInterval: interval,
		streets,
		districts,
		landcover,
		nature,
		monuments,
		terrain,
		buildingBase,
		sheet,
		selectedParcel,
		northRotation,
		warnings,
		fetchedAt: new Date().toISOString()
	};
}

/**
 * Obrys wybranej działki (GeoJSON WGS84) → poligony w układzie docelowym,
 * pierścienie bez powtórzonego punktu zamykającego (naroża bez duplikatów).
 */
export function projectParcel(
	g: GJ.Polygon | GJ.MultiPolygon | null | undefined,
	toTarget: (p: XY) => XY
): Polygon[] {
	if (!g) return [];
	const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
	return polys
		.map((poly) =>
			poly
				.map((ring) => {
					const pts = ring.map((p) => toTarget([p[0], p[1]]));
					const [a, b] = [pts[0], pts[pts.length - 1]];
					if (pts.length > 1 && a[0] === b[0] && a[1] === b[1]) pts.pop();
					return pts;
				})
				.filter((r) => r.length >= 3)
		)
		.filter((poly) => poly.length);
}
