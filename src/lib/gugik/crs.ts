// Polskie układy współrzędnych i przeliczenia (proj4)

import proj4 from 'proj4';
import type { Bounds, CrsMode, XY } from './types';

export const PL1992 =
	'+proj=tmerc +lat_0=0 +lon_0=19 +k=0.9993 +x_0=500000 +y_0=-5300000 +ellps=GRS80 +units=m +no_defs';

const PL2000_ZONES = [
	{ zone: 5, epsg: 2176, lon0: 15, maxLon: 16.5 },
	{ zone: 6, epsg: 2177, lon0: 18, maxLon: 19.5 },
	{ zone: 7, epsg: 2178, lon0: 21, maxLon: 22.5 },
	{ zone: 8, epsg: 2179, lon0: 24, maxLon: Infinity }
];

export interface Crs {
	epsg: number;
	name: string;
	proj4: string;
}

/** Układ docelowy; strefa PL-2000 wg długości geograficznej środka obszaru */
export function resolveCrs(mode: CrsMode, centerLon: number): Crs {
	if (mode === 'pl1992') return { epsg: 2180, name: 'PL-1992 (EPSG:2180)', proj4: PL1992 };
	const z = PL2000_ZONES.find((s) => centerLon < s.maxLon)!;
	return {
		epsg: z.epsg,
		name: `PL-2000 strefa ${z.zone} (EPSG:${z.epsg})`,
		proj4: `+proj=tmerc +lat_0=0 +lon_0=${z.lon0} +k=0.999923 +x_0=${z.zone * 1_000_000 + 500_000} +y_0=0 +ellps=GRS80 +units=m +no_defs`
	};
}

/** Zasięg Polski (z zapasem) */
export function isInPoland(b: Bounds): boolean {
	return b.south >= 48.9 && b.north <= 55.0 && b.west >= 14.0 && b.east <= 24.3;
}

/** Prostokąt WGS84 → zasięg [minE, minN, maxE, maxN] w danym układzie */
export function boundsToExtent(b: Bounds, proj: string): [number, number, number, number] {
	const fwd = proj4('EPSG:4326', proj);
	const pts = [
		[b.west, b.south],
		[b.east, b.south],
		[b.east, b.north],
		[b.west, b.north]
	].map((p) => fwd.forward(p) as XY);
	const xs = pts.map((p) => p[0]);
	const ys = pts.map((p) => p[1]);
	return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** Przeliczenie punktu między układami (np. PL-1992 → PL-2000) */
export function transformer(from: string, to: string): (p: XY) => XY {
	if (from === to) return (p) => p;
	const t = proj4(from, to);
	return (p) => t.forward(p) as XY;
}

/** PL-1992 → WGS84 [lon, lat] */
export function pl1992ToWgs84(e: number, n: number): [number, number] {
	return proj4(PL1992, 'EPSG:4326').forward([e, n]) as [number, number];
}

/** Bufor w metrach wokół prostokąta WGS84 (przybliżenie wystarczające dla kilkuset metrów) */
export function bufferBounds(b: Bounds, meters: number): Bounds {
	const lat = (b.north + b.south) / 2;
	const dLat = meters / 111_320;
	const dLon = meters / (111_320 * Math.cos((lat * Math.PI) / 180));
	return { west: b.west - dLon, east: b.east + dLon, south: b.south - dLat, north: b.north + dLat };
}

/** Wymiary prostokąta w metrach */
export function boundsSizeMeters(b: Bounds): { width: number; height: number } {
	const lat = (b.north + b.south) / 2;
	return {
		width: (b.east - b.west) * 111_320 * Math.cos((lat * Math.PI) / 180),
		height: (b.north - b.south) * 111_320
	};
}
