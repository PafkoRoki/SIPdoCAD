// Parametry eksportu ⇄ adres zapytania (wspólne dla przeglądarki i serwera)

import { boundsSizeMeters, isInPoland } from './crs';
import { EXPORT_LAYERS, SCALES, type ExportLayer, type ExportOptions, type Scale } from './types';
import { SHEET_FORMATS, type SheetOptions } from './sheet';

/** Maksymalny bok obszaru eksportu w metrach (EGiB w miastach jest bardzo gęsty) */
export const MAX_SIDE_M = 3000;

export const DEFAULT_OPTIONS: Omit<ExportOptions, 'bounds'> = {
	layers: ['dzialki', 'budynki'],
	crs: 'pl2000',
	origin: 'global',
	scale: 500,
	hatchBuildings: true,
	buildings3d: false,
	floorHeight: 3,
	contourInterval: 0,
	sheet: null,
	northArrow: true
};

export function toQuery(o: ExportOptions): URLSearchParams {
	const b = o.bounds;
	return new URLSearchParams({
		bbox: [b.west, b.south, b.east, b.north].map((v) => v.toFixed(6)).join(','),
		warstwy: o.layers.join(','),
		uklad: o.crs,
		wspolrzedne: o.origin,
		skala: String(o.scale),
		wypelnienie: o.hatchBuildings ? '1' : '0',
		bryly: o.buildings3d ? '1' : '0',
		kondygnacja: String(o.floorHeight),
		ciecie: String(o.contourInterval),
		arkusz: o.sheet ? `${o.sheet.format}-${o.sheet.orientation}` : '',
		polnoc: o.northArrow ? '1' : '0'
	});
}

/** Odczyt i walidacja – zwraca opcje albo komunikat błędu */
export function fromQuery(q: URLSearchParams): ExportOptions | string {
	const bb = (q.get('bbox') || '').split(',').map(Number);
	if (bb.length !== 4 || bb.some((v) => !Number.isFinite(v))) return 'Nieprawidłowy obszar';
	const [west, south, east, north] = bb;
	const bounds = { west, south, east, north };
	if (east <= west || north <= south) return 'Nieprawidłowy obszar';
	if (!isInPoland(bounds)) return 'Obszar poza Polską – usługi GUGiK obejmują tylko Polskę';
	const { width, height } = boundsSizeMeters(bounds);
	if (width > MAX_SIDE_M || height > MAX_SIDE_M)
		return `Obszar za duży (${Math.round(width)} × ${Math.round(height)} m) – maksymalnie ${MAX_SIDE_M} × ${MAX_SIDE_M} m`;

	const layers = (q.get('warstwy') || '')
		.split(',')
		.filter((l): l is ExportLayer => (EXPORT_LAYERS as string[]).includes(l));
	if (!layers.length) return 'Nie wybrano żadnej warstwy';

	const scale = Number(q.get('skala'));
	const floor = Number(q.get('kondygnacja'));
	const interval = Number(q.get('ciecie'));
	return {
		bounds,
		layers,
		crs: q.get('uklad') === 'pl1992' ? 'pl1992' : 'pl2000',
		origin: q.get('wspolrzedne') === 'local' ? 'local' : 'global',
		scale: (SCALES as number[]).includes(scale) ? (scale as Scale) : 500,
		hatchBuildings: q.get('wypelnienie') !== '0',
		buildings3d: q.get('bryly') === '1',
		floorHeight: floor >= 2 && floor <= 6 ? floor : 3,
		contourInterval: [0.5, 1, 2, 5, 10].includes(interval) ? interval : 0,
		sheet: parseSheet(q.get('arkusz')),
		northArrow: q.get('polnoc') !== '0'
	};
}

/** „A3-poziom” → { format: 'A3', orientation: 'poziom' } */
export function parseSheet(v: string | null): SheetOptions | null {
	const m = /^([AB][0-4])-(pion|poziom)$/.exec(v || '');
	if (!m || !(SHEET_FORMATS as readonly string[]).includes(m[1])) return null;
	return { format: m[1] as SheetOptions['format'], orientation: m[2] as SheetOptions['orientation'] };
}
