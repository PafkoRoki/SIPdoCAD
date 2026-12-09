// Zapis danych GUGiK do DXF (AutoCAD 2007, UTF-8), współrzędne X = E, Y = N

import {
	DxfWriter,
	Units,
	point3d,
	LWPolylineFlags,
	HatchBoundaryPaths,
	HatchPolylineBoundary,
	HatchPredefinedPatterns,
	TextHorizontalAlignment,
	TextVerticalAlignment,
	vertex,
	pattern
} from '@tarikjabiri/dxf';
import earcut from 'earcut';
import type { CollectedData, ExportOptions, Feature, Polygon, Ring, XY } from './types';
import { clipBoundary, clipLine, clipPolygon, type Rect } from './clip';
import { NORTH_ARROW, NORTH_ARROW_HEIGHT } from './northArrow';
import { sheetLabel } from './sheet';

/** Warstwy DXF: nazwa (bez polskich znaków) i kolor ACI */
/** Typ linii przerywanej (wybrana działka) */
export const DASHED_LTYPE = 'KRESKOWA';

export const LAYERS = {
	parcels: ['EGIB_DZIALKI', 5],
	parcelNumbers: ['EGIB_DZIALKI_NUMERY', 5],
	selectedParcel: ['DZIALKA_WYBRANA', 1],
	selectedParcelCorners: ['DZIALKA_WYBRANA_NAROZA', 1],
	buildings: ['EGIB_BUDYNKI', 1],
	buildingsFill: ['EGIB_BUDYNKI_WYPELNIENIE', 9],
	buildingsLabels: ['EGIB_BUDYNKI_OPIS', 1],
	buildings3d: ['BUDYNKI_3D', 8],
	addresses: ['PRG_ADRESY', 6],
	contours: ['NMT_WARSTWICE', 32],
	contoursMain: ['NMT_WARSTWICE_ZASADNICZE', 30],
	contourLabels: ['NMT_WARSTWICE_OPIS', 30],
	streets: ['PRG_ULICE', 8],
	streetNames: ['PRG_ULICE_NAZWY', 7],
	obreby: ['PRG_OBREBY', 3],
	obrebyNames: ['PRG_OBREBY_NAZWY', 3],
	gminy: ['PRG_GMINY', 6],
	gminyNames: ['PRG_GMINY_NAZWY', 6],
	natureLabels: ['GDOS_OPIS', 94],
	monuments: ['GDOS_POMNIKI_PRZYRODY', 94],
	terrain: ['NMT_TEREN_3D', 252],
	frame: ['RAMKA_OBSZARU', 3],
	sheetPaper: ['ARKUSZ_FORMAT', 8],
	sheetFrame: ['ARKUSZ_RAMKA', 7],
	sheetText: ['ARKUSZ_OPIS', 7],
	sheetCenter: ['ARKUSZ_SRODEK', 1],
	north: ['POLNOC', 7],
	info: ['INFO', 7]
} as const;

/** Pokrycie terenu (BDOT10k): kolor ACI i czy wypełniać */
const LANDCOVER_STYLE: Record<string, [number, boolean]> = {
	ZABUDOWA: [8, false],
	KOMUNIKACJA: [9, false],
	PLACE: [9, false],
	ZIELEN: [82, true],
	LASY: [94, true],
	WODY: [151, true],
	UPRAWY: [52, false],
	INNE: [9, false]
};

/** Formy ochrony przyrody (GDOŚ): kolor ACI */
const NATURE_COLOR: Record<string, number> = {
	PARK_NARODOWY: 94,
	REZERWAT: 96,
	PARK_KRAJOBRAZOWY: 84,
	OCHK: 74,
	NATURA2000: 132,
	UZYTEK_EKOLOGICZNY: 92,
	ZESPOL_PK: 86,
	STANOWISKO_DOK: 42,
	POMNIK_PRZYRODY: 94
};

// ---------------------------------------------------------------------------
// Geometria pomocnicza
// ---------------------------------------------------------------------------

function signedArea(r: Ring): number {
	let a = 0;
	for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
	return a / 2;
}

function inside(x: number, y: number, r: Ring): boolean {
	let c = false;
	for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
		const [xi, yi] = r[i];
		const [xj, yj] = r[j];
		if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
	}
	return c;
}

/** Punkt opisu wewnątrz poligonu (środek ciężkości lub środek najdłuższej cięciwy poziomej) */
export function labelPoint(poly: Polygon): XY {
	const outer = poly[0];
	const a = signedArea(outer);
	if (Math.abs(a) < 1e-9) return outer[0];
	let cx = 0;
	let cy = 0;
	for (let i = 0, j = outer.length - 1; i < outer.length; j = i++) {
		const f = outer[j][0] * outer[i][1] - outer[i][0] * outer[j][1];
		cx += (outer[j][0] + outer[i][0]) * f;
		cy += (outer[j][1] + outer[i][1]) * f;
	}
	cx /= 6 * a;
	cy /= 6 * a;
	const isIn = (x: number, y: number) =>
		inside(x, y, outer) && !poly.slice(1).some((h) => inside(x, y, h));
	if (isIn(cx, cy)) return [cx, cy];

	const xs: number[] = [];
	for (const r of poly)
		for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
			const [xi, yi] = r[i];
			const [xj, yj] = r[j];
			if (yi > cy !== yj > cy) xs.push(((xj - xi) * (cy - yi)) / (yj - yi) + xi);
		}
	xs.sort((p, q) => p - q);
	let best: XY = outer[0];
	let len = -1;
	for (let i = 0; i + 1 < xs.length; i += 2)
		if (xs[i + 1] - xs[i] > len) {
			len = xs[i + 1] - xs[i];
			best = [(xs[i] + xs[i + 1]) / 2, cy];
		}
	return best;
}

/** Czcionka wszystkich opisów: ISOCPEUR (TrueType dostarczany z AutoCAD) */
export const FONT_FILE = 'isocpeur.ttf';
export const TEXT_STYLE = 'SIP_OPISY';

function largestPolygon(f: Feature): Polygon {
	return f.polygons.reduce((m, p) => (Math.abs(signedArea(p[0])) > Math.abs(signedArea(m[0])) ? p : m));
}

/** Opis budynku jak na mapie zasadniczej: funkcja + kondygnacje nadziemne, np. „m5” */
export function buildingLabel(p: Record<string, string>): string {
	return `${(p.RODZAJ || '').trim()}${(p.KONDYGNACJE_NADZIEMNE || '').trim()}`;
}

function floors(p: Record<string, string>): number {
	const n = parseInt(p.KONDYGNACJE_NADZIEMNE || '', 10);
	return Number.isFinite(n) && n > 0 ? n : 1;
}

/** Numer adresowy, np. „99A” */
export function addressLabel(p: Record<string, string>): string {
	return (p.NUMER_PORZADKOWY || p.NUMER || '').trim();
}

// ---------------------------------------------------------------------------
// Eksport
// ---------------------------------------------------------------------------

export interface DxfResult {
	dxf: string;
	basePoint: XY;
	stats: {
		parcels: number;
		buildings: number;
		addresses: number;
		contours: number;
		streets: number;
		districts: number;
		landcover: number;
		nature: number;
		terrain: number;
	};
}

export function toDxf(data: CollectedData, opts: ExportOptions): DxfResult {
	const dxf = new DxfWriter();
	dxf.setUnits(Units.Meters);

	// Warstwy tworzone przy pierwszym użyciu – w pliku są tylko te, które mają obiekty
	const created = new Set<string>();
	const useLayer = (name: string, color: number, lineType = 'CONTINUOUS') => {
		if (!created.has(name)) {
			dxf.addLayer(name, color, lineType);
			created.add(name);
		}
		dxf.setCurrentLayerName(name);
	};

	// Punkt bazowy dla współrzędnych lokalnych: lewy dolny róg danych, w dół do pełnych 100 m
	let minE = data.extent[0];
	let minN = data.extent[1];
	const scan = (p: XY) => {
		if (p[0] < minE) minE = p[0];
		if (p[1] < minN) minN = p[1];
	};
	for (const f of [...data.parcels, ...data.buildings])
		for (const poly of f.polygons) for (const r of poly) r.forEach(scan);
	if (data.sheet) {
		minE = data.sheet.paper[0];
		minN = data.sheet.paper[1];
	}
	const base: XY = opts.origin === 'local' ? [Math.floor(minE / 100) * 100, Math.floor(minN / 100) * 100] : [0, 0];

	// Arkusz: wszystko przycinane do pola rysunku
	const clip: Rect | null = data.sheet ? data.sheet.drawing : null;
	const inside = (p: XY) => !clip || (p[0] >= clip[0] && p[0] <= clip[2] && p[1] >= clip[1] && p[1] <= clip[3]);
	/** Poligony obiektu w ramce (do wypełnień i opisów) */
	const visiblePolys = (f: Feature): Polygon[] =>
		clip ? f.polygons.map((q) => clipPolygon(q, clip)).filter((q): q is Polygon => !!q) : f.polygons;
	const biggest = (polys: Polygon[]) =>
		polys.reduce((m, q) => (Math.abs(signedArea(q[0])) > Math.abs(signedArea(m[0])) ? q : m));
	let parcelCount = 0;
	let buildingCount = 0;
	const P = (p: XY, z = 0) => point3d(p[0] - base[0], p[1] - base[1], z);

	const textH = (2 * opts.scale) / 1000; // 2 mm na wydruku
	const layer = (k: keyof typeof LAYERS) => useLayer(LAYERS[k][0], LAYERS[k][1]);

	const polyline = (ring: Ring, closed: boolean, elevation?: number) =>
		dxf.addLWPolyline(
			ring.map((p) => ({ point: P(p) })),
			{ flags: closed ? LWPolylineFlags.Closed : LWPolylineFlags.None, elevation }
		);

	// Styl tekstu z czcionką ISOCPEUR – przypisany do wszystkich opisów
	const style = dxf.tables.addStyle(TEXT_STYLE);
	style.fontFileName = FONT_FILE;
	style.widthFactor = 1;
	const text = (...args: Parameters<typeof dxf.addText>) => {
		const t = dxf.addText(...args);
		t.textStyle = TEXT_STYLE;
		return t;
	};

	const centeredText = (p: XY, h: number, value: string, rotation = 0) => {
		const pt = P(p);
		text(pt, h, value, {
			horizontalAlignment: TextHorizontalAlignment.Center,
			verticalAlignment: TextVerticalAlignment.Middle,
			secondAlignmentPoint: pt,
			rotation
		});
	};

	/** Obrys: zamknięte pierścienie albo – w arkuszu – linie przycięte do ramki */
	const outline = (f: Feature) => {
		if (!clip) {
			for (const poly of f.polygons) for (const r of poly) polyline(r, true);
			return;
		}
		for (const poly of f.polygons) for (const part of clipBoundary(poly, clip)) polyline(part, false);
	};

	const hatch = (poly: Polygon) => {
		const paths = new HatchBoundaryPaths();
		for (const r of poly) {
			const b = new HatchPolylineBoundary();
			for (const p of r) b.add(vertex(p[0] - base[0], p[1] - base[1]));
			paths.addPolylineBoundary(b);
		}
		dxf.addHatch(paths, pattern({ name: HatchPredefinedPatterns.SOLID }));
	};

	/** Tekst wzdłuż najdłuższego fragmentu linii (czytelny – nie do góry nogami) */
	const textAlong = (parts: Ring[], h: number, text: string) => {
		let best: [XY, XY] | null = null;
		let bestLen = 0;
		for (const part of parts)
			for (let i = 0; i + 1 < part.length; i++) {
				const len = Math.hypot(part[i + 1][0] - part[i][0], part[i + 1][1] - part[i][1]);
				if (len > bestLen) {
					bestLen = len;
					best = [part[i], part[i + 1]];
				}
			}
		if (!best || bestLen < h * text.length * 0.5) return;
		const [a, b] = best;
		let ang = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
		if (ang > 90) ang -= 180;
		if (ang < -90) ang += 180;
		centeredText([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], h, text, ang);
	};

	// --- Działki ---
	for (const f of data.parcels) {
		const vis = visiblePolys(f);
		if (!vis.length) continue;
		parcelCount++;
		layer('parcels');
		outline(f);
		const nr = f.props.NUMER_DZIALKI;
		if (nr) {
			layer('parcelNumbers');
			centeredText(labelPoint(biggest(vis)), textH, nr);
		}
	}

	// --- Budynki ---
	for (const f of data.buildings) {
		const vis = visiblePolys(f);
		if (!vis.length) continue;
		buildingCount++;
		layer('buildings');
		outline(f);
		if (opts.hatchBuildings) {
			layer('buildingsFill');
			for (const poly of vis) hatch(poly);
		}
		const lbl = buildingLabel(f.props);
		if (lbl) {
			layer('buildingsLabels');
			centeredText(labelPoint(biggest(vis)), textH * 0.8, lbl);
		}
	}

	// --- Bryły 3D: ściany i płaski dach (3DFACE) ---
	if (opts.buildings3d && data.buildings.length) {
		layer('buildings3d');
		data.buildings.forEach((f, bi) => {
			if (clip && !inside(labelPoint(largestPolygon(f)))) return;
			// podstawa na terenie (gdy pobrano NMT), inaczej na z = 0
			const z0 = data.buildingBase?.[bi] ?? 0;
			const h = z0 + floors(f.props) * opts.floorHeight;
			for (const poly of f.polygons) {
				for (const r of poly)
					for (let i = 0; i < r.length; i++) {
						const a = r[i];
						const b = r[(i + 1) % r.length];
						dxf.add3dFace(P(a, z0), P(b, z0), P(b, h), P(a, h));
					}
				const flat: number[] = [];
				const holes: number[] = [];
				poly.forEach((r, i) => {
					if (i) holes.push(flat.length / 2);
					for (const p of r) flat.push(p[0], p[1]);
				});
				const tri = earcut(flat, holes.length ? holes : undefined);
				for (let t = 0; t < tri.length; t += 3) {
					const v = [tri[t], tri[t + 1], tri[t + 2]].map((k) => P([flat[2 * k], flat[2 * k + 1]], h));
					dxf.add3dFace(v[0], v[1], v[2], v[2]);
				}
			}
		});
	}

	// --- Punkty adresowe: numer porządkowy ---
	if (data.addresses.length) {
		layer('addresses');
		for (const f of data.addresses) {
			const nr = addressLabel(f.props);
			for (const p of f.points) {
				if (!inside(p)) continue;
				dxf.addPoint(p[0] - base[0], p[1] - base[1], 0);
				if (nr) centeredText([p[0], p[1] + textH * 0.9], textH * 0.8, nr);
			}
		}
	}

	// --- Warstwice: rzędna jako elevation polilinii; co piąta – zasadnicza z opisem ---
	const main = data.contourInterval * 5;
	const contourLines = clip
		? data.contours.flatMap((c) => clipLine(c.points, clip).map((points) => ({ level: c.level, points })))
		: data.contours;
	for (const c of contourLines) {
		const isMain = Math.abs(c.level / main - Math.round(c.level / main)) < 1e-6;
		layer(isMain ? 'contoursMain' : 'contours');
		const closed = c.points.length > 3 && c.points[0][0] === c.points[c.points.length - 1][0] && c.points[0][1] === c.points[c.points.length - 1][1];
		polyline(closed ? c.points.slice(0, -1) : c.points, closed, c.level);
		if (isMain && c.points.length > 4) {
			const i = Math.floor(c.points.length / 2);
			const a = c.points[i - 1];
			const b = c.points[i];
			let ang = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
			if (ang > 90) ang -= 180;
			if (ang < -90) ang += 180;
			layer('contourLabels');
			centeredText(b, textH * 0.8, formatLevel(c.level), ang);
		}
	}

	// --- Pokrycie terenu (BDOT10k): obrysy i wypełnienia wody, zieleni, lasów ---
	for (const a of data.landcover) {
		const [color, fill] = LANDCOVER_STYLE[a.kind] ?? LANDCOVER_STYLE.INNE;
		useLayer(`BDOT_${a.kind}`, color);
		for (const r of a.boundary) polyline(r, false);
		if (fill) {
			useLayer(`BDOT_${a.kind}_WYPELNIENIE`, color);
			for (const poly of a.polygons) hatch(poly);
		}
	}

	// --- Granice obrębów i gmin ---
	for (const a of data.districts) {
		const gm = a.kind === 'GMINA';
		layer(gm ? 'gminy' : 'obreby');
		for (const r of a.boundary) polyline(r, false);
		if (a.label && a.name) {
			layer(gm ? 'gminyNames' : 'obrebyNames');
			centeredText(a.label, textH * (gm ? 1.6 : 1.3), a.name);
		}
	}

	// --- Ulice: osie i nazwy wzdłuż osi ---
	for (const st of data.streets) {
		layer('streets');
		for (const part of st.parts) polyline(part, false);
		if (st.name) {
			layer('streetNames');
			textAlong(st.parts, textH * 1.2, st.name);
		}
	}

	// --- Ochrona przyrody (GDOŚ) ---
	for (const a of data.nature) {
		useLayer(`GDOS_${a.kind}`, NATURE_COLOR[a.kind] ?? 94);
		for (const r of a.boundary) polyline(r, false);
		if (a.label && a.name) {
			layer('natureLabels');
			centeredText(a.label, textH, a.name);
		}
	}
	if (data.monuments.length) {
		layer('monuments');
		for (const m of data.monuments) {
			dxf.addCircle(P(m.point), textH * 0.6);
			centeredText([m.point[0], m.point[1] - textH * 1.4], textH * 0.7, m.name);
		}
	}

	// --- Teren 3D z NMT: czworokąty 3DFACE w rzędnych PL-EVRF2007-NH ---
	let terrainFaces = 0;
	if (data.terrain) {
		layer('terrain');
		const { rows, cols, xyz } = data.terrain;
		const v = (i: number, j: number) => {
			const k = (i * cols + j) * 3;
			return [xyz[k], xyz[k + 1], xyz[k + 2]] as const;
		};
		for (let i = 0; i + 1 < rows; i++)
			for (let j = 0; j + 1 < cols; j++) {
				const q = [v(i, j), v(i, j + 1), v(i + 1, j + 1), v(i + 1, j)];
				if (q.some((p) => !Number.isFinite(p[2]) || !inside([p[0], p[1]]))) continue;
				dxf.add3dFace(...(q.map((p) => P([p[0], p[1]], p[2])) as [ReturnType<typeof P>, ReturnType<typeof P>, ReturnType<typeof P>, ReturnType<typeof P>]));
				terrainFaces++;
			}
	}

	// --- Wybrana działka: obrys linią przerywaną, każde naroże kropką ---
	if (data.selectedParcel.length) {
		const paper = opts.scale / 1000; // metry terenu na 1 mm wydruku
		// Typ linii w jednostkach rysunku: kreska 4 mm, przerwa 2 mm na wydruku
		dxf.tables.addLType(DASHED_LTYPE, '__ __ __', [4 * paper, -2 * paper]);
		useLayer(LAYERS.selectedParcel[0], LAYERS.selectedParcel[1], DASHED_LTYPE);
		for (const poly of data.selectedParcel) {
			if (!clip) for (const r of poly) dxf.addLWPolyline(r.map((p) => ({ point: P(p) })), { flags: LWPolylineFlags.Closed, constantWidth: 0.35 * paper });
			else
				for (const part of clipBoundary(poly, clip))
					dxf.addLWPolyline(part.map((p) => ({ point: P(p) })), { flags: LWPolylineFlags.None, constantWidth: 0.35 * paper });
		}
		// Kropka = „donut”: zamknięta polilinia z dwóch łuków (bulge 1) o szerokości równej połowie średnicy
		const d = 1.2 * paper;
		layer('selectedParcelCorners');
		for (const poly of data.selectedParcel)
			for (const r of poly)
				for (const p of r) {
					if (!inside(p)) continue;
					dxf.addLWPolyline(
						[
							{ point: P([p[0] - d / 4, p[1]]), bulge: 1 },
							{ point: P([p[0] + d / 4, p[1]]), bulge: 1 }
						],
						{ flags: LWPolylineFlags.Closed, constantWidth: d / 2 }
					);
				}
	}

	// --- Strzałka północy: blok POLNOC (geometria z pliku użytkownika), obrócony o zbieżność południków ---
	const [e0, n0, e1, n1] = data.sheet ? data.sheet.drawing : data.extent;
	const mm = opts.scale / 1000; // metry terenu na 1 mm papieru
	if (opts.northArrow) {
		const blk = dxf.addBlock('POLNOC');
		for (const [a, b] of NORTH_ARROW.lines) blk.addLine(point3d(a[0], a[1], 0), point3d(b[0], b[1], 0));
		const arc = NORTH_ARROW.arc;
		blk.addArc(point3d(arc.center[0], arc.center[1], 0), arc.radius, arc.start, arc.end);
		const paths = new HatchBoundaryPaths();
		for (const ring of NORTH_ARROW.fill) {
			const bnd = new HatchPolylineBoundary();
			for (const p of ring) bnd.add(vertex(p[0], p[1]));
			paths.addPolylineBoundary(bnd);
		}
		blk.addHatch(paths, pattern({ name: HatchPredefinedPatterns.SOLID }));
		// wysokość 18 mm na wydruku, prawy górny róg pola rysunku
		const k = (18 * mm) / NORTH_ARROW_HEIGHT;
		const at: XY = [e1 - 14 * mm, n1 - 14 * mm];
		layer('north');
		dxf.addInsert('POLNOC', P(at), { scaleFactor: { x: k, y: k, z: k }, rotationAngle: data.northRotation });
	}

	const info = [
		`Źródło: Główny Urząd Geodezji i Kartografii – EGiB, PRG, NMT, BDOT10k${data.nature.length || data.monuments.length ? '; GDOŚ' : ''}`,
		`Układ: ${data.crsName}; X = wschód (E), Y = północ (N); wysokości PL-EVRF2007-NH`,
		opts.origin === 'local'
			? `Współrzędne LOKALNE – punkt (0,0) = E ${base[0].toFixed(2)}, N ${base[1].toFixed(2)}`
			: 'Współrzędne globalne',
		data.contours.length
			? `Warstwice co ${formatLevel(data.contourInterval)} m (zasadnicze co ${formatLevel(main)} m)`
			: '',
		`Data pobrania: ${data.fetchedAt.slice(0, 10)} · Materiał poglądowy – nie zastępuje mapy do celów projektowych`
	].filter(Boolean);

	if (data.sheet && opts.sheet) {
		// --- Arkusz: krawędź papieru, ramka, pas opisu ---
		const sh = data.sheet;
		const rect = (r: Rect, width = 0) =>
			dxf.addLWPolyline(
				(
					[
						[r[0], r[1]],
						[r[2], r[1]],
						[r[2], r[3]],
						[r[0], r[3]]
					] as XY[]
				).map((p) => ({ point: P(p) })),
				{ flags: LWPolylineFlags.Closed, constantWidth: width }
			);
		layer('sheetPaper');
		rect(sh.paper);
		layer('sheetFrame');
		rect(sh.frame, 0.5 * mm);
		dxf.addLine(P([sh.legend[0], sh.legend[3]]), P([sh.legend[2], sh.legend[3]]));
		// Krzyż w środku pola rysunku (ramiona po 5 mm na papierze)
		layer('sheetCenter');
		const cx = (sh.drawing[0] + sh.drawing[2]) / 2;
		const cy = (sh.drawing[1] + sh.drawing[3]) / 2;
		dxf.addLine(P([cx - 5 * mm, cy]), P([cx + 5 * mm, cy]));
		dxf.addLine(P([cx, cy - 5 * mm]), P([cx, cy + 5 * mm]));
		// Pas opisu: po lewej skala i format (większe), po prawej metryka
		layer('sheetText');
		const lx = sh.legend[0] + 4 * mm;
		const top = sh.legend[3];
		text(P([lx, top - 6 * mm]), 3.5 * mm, `Skala 1:${opts.scale}`);
		text(P([lx, top - 11 * mm]), 2 * mm, `${sheetLabel(opts.sheet)} · SIP do CAD`);
		const rx = sh.legend[0] + (sh.legend[2] - sh.legend[0]) * 0.32;
		info.slice(0, 5).forEach((t, i) => text(P([rx, top - 3.6 * mm - i * 2.6 * mm]), 1.6 * mm, t));
	} else {
		// --- Ramka wybranego obszaru i metryka pod nią ---
		layer('frame');
		polyline(
			[
				[e0, n0],
				[e1, n0],
				[e1, n1],
				[e0, n1]
			],
			true
		);
		layer('info');
		info.forEach((t, i) => text(P([e0, n0 - textH * 2 * (i + 1)]), textH, t));
	}

	// --- Widok startowy po otwarciu pliku: arkusz albo obszar eksportu wyśrodkowany na ekranie ---
	// Biblioteka sama liczy widok z obwiedni obiektów, ale HATCH zgłasza obwiednię w punkcie (0,0),
	// przez co plik otwierał się z widokiem od 0,0 do współrzędnych w PL-2000. Widok ustawiamy jawnie.
	const viewRect: Rect = data.sheet
		? data.sheet.paper
		: [e0, n0 - textH * 2 * (info.length + 1), e1, n1]; // obszar + metryka pod ramką
	const view = startView(viewRect, base);
	dxf.modelSpace.centerView = () => point3d(view.center[0], view.center[1]);
	dxf.modelSpace.viewHeight = () => view.height;
	dxf.setVariable('$EXTMIN', { 10: view.min[0], 20: view.min[1], 30: 0 });
	dxf.setVariable('$EXTMAX', { 10: view.max[0], 20: view.max[1], 30: 0 });

	return {
		dxf: dxf.stringify(),
		basePoint: base,
		stats: {
			parcels: parcelCount,
			buildings: buildingCount,
			addresses: data.addresses.length,
			contours: data.contours.length,
			streets: data.streets.length,
			districts: data.districts.length,
			landcover: data.landcover.length,
			nature: data.nature.length + data.monuments.length,
			terrain: terrainFaces
		}
	};
}

export function formatLevel(v: number): string {
	return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

/**
 * Widok startowy dla prostokąta [minE, minN, maxE, maxN] (współrzędne terenowe) w jednostkach rysunku:
 * środek, wysokość widoku (z zapasem 8 % i z uwzględnieniem ekranu ok. 16:9) i narożniki zasięgu.
 */
export function startView(r: Rect, base: XY = [0, 0]) {
	const [x0, y0, x1, y1] = [r[0] - base[0], r[1] - base[1], r[2] - base[0], r[3] - base[1]];
	const w = x1 - x0;
	const h = y1 - y0;
	const ASPECT = 16 / 9;
	return {
		center: [(x0 + x1) / 2, (y0 + y1) / 2] as XY,
		height: Math.max(h, w / ASPECT) * 1.08,
		min: [x0, y0] as XY,
		max: [x1, y1] as XY
	};
}
