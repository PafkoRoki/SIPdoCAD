// Wyszukiwanie: działki (ULDK) i adresy / miejscowości (UUG) – usługi GUGiK

import { pl1992ToWgs84 } from '$lib/gugik/crs';
import { SERVICES } from './collect';
import { getText } from './net';
import type { Bounds, SearchResult } from '$lib/gugik/types';
import type * as GJ from 'geojson';

/** Czy zapytanie wygląda na działkę: identyfikator TERYT lub „obręb numer” z numerem typu 12 / 12/3 */
export function looksLikeParcel(q: string): boolean {
	return /^\d{6}_\d\.\d{4}\./.test(q) || /\s\d+(\/\d+)?$/.test(q.trim()) && !/,/.test(q);
}


/** POLYGON((lon lat, ...)) / MULTIPOLYGON → GeoJSON + zasięg */
export function wktToGeoJson(wkt: string): { geometry: GJ.Polygon | GJ.MultiPolygon; bounds: Bounds } {
	const body = wkt.replace(/^SRID=\d+;/, '').trim();
	// Pierścień: „x y, x y, …” w najgłębszych nawiasach
	const ringsOf = (s: string) =>
		[...s.matchAll(/\(([^()]+)\)/g)].map((m) =>
			m[1].split(',').map((p) => p.trim().split(/\s+/).map(Number) as [number, number])
		);
	let geometry: GJ.Polygon | GJ.MultiPolygon;
	if (/^MULTIPOLYGON/i.test(body)) {
		// Każdy poligon to grupa „((…),(…))”
		const groups = [...body.matchAll(/\(\s*(\([^()]+\)(?:\s*,\s*\([^()]+\))*)\s*\)/g)].map((m) => m[1]);
		geometry = { type: 'MultiPolygon', coordinates: groups.map(ringsOf) };
	} else {
		geometry = { type: 'Polygon', coordinates: ringsOf(body) };
	}
	const all = (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates).flat(2);
	const xs = all.map((p: GJ.Position) => p[0]);
	const ys = all.map((p: GJ.Position) => p[1]);
	return {
		geometry,
		bounds: { west: Math.min(...xs), east: Math.max(...xs), south: Math.min(...ys), north: Math.max(...ys) }
	};
}

/**
 * Środek geometryczny (centroid) obrysu działki. Centroid zachowuje się zgodnie
 * z przekształceniami afinicznymi, więc na obszarze działki liczenie w stopniach
 * daje ten sam punkt co w układzie płaskim. Otwory odejmowane, części sumowane wagą pola.
 */
export function polygonCentroid(g: GJ.Polygon | GJ.MultiPolygon): [number, number] | null {
	const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
	let A = 0;
	let cx = 0;
	let cy = 0;
	for (const poly of polys)
		for (const ring of poly) {
			// obrys liczy się dodatnio, otwory ujemnie – niezależnie od kierunku pierścieni
			let a = 0;
			let x = 0;
			let y = 0;
			for (let i = 0, n = ring.length; i < n; i++) {
				const [x0, y0] = ring[i];
				const [x1, y1] = ring[(i + 1) % n];
				const k = x0 * y1 - x1 * y0;
				a += k;
				x += (x0 + x1) * k;
				y += (y0 + y1) * k;
			}
			if (!a) continue;
			const w = ring === poly[0] ? Math.abs(a) : -Math.abs(a);
			A += w;
			cx += (x / (3 * a)) * w;
			cy += (y / (3 * a)) * w;
		}
	return A ? [cx / A, cy / A] : null;
}

const ULDK_RESULT = 'id,voivodeship,county,commune,region,parcel,geom_wkt';

/** Wiersze odpowiedzi ULDK → wyniki „działka” ze środkiem w centroidzie obrysu */
function parseUldk(text: string): SearchResult[] {
	const lines = text.trim().split(/\r?\n/);
	if (!lines.length || lines[0].startsWith('-1')) return [];
	return lines
		.slice(1)
		.filter((l) => l.includes('|'))
		.slice(0, 10)
		.map((l) => {
			const [id, woj, pow, gmina, obreb, nr, wkt] = l.split('|');
			const { geometry, bounds } = wktToGeoJson(wkt);
			const [lon, lat] = polygonCentroid(geometry) ?? [(bounds.west + bounds.east) / 2, (bounds.south + bounds.north) / 2];
			return {
				kind: 'dzialka' as const,
				label: `Działka ${nr}, obręb ${obreb}`,
				detail: `${gmina}, ${pow}, ${woj} · ${id}`,
				lon,
				lat,
				bounds,
				geometry
			};
		});
}

export async function searchParcels(q: string): Promise<SearchResult[]> {
	const url = `${SERVICES.uldk}?request=GetParcelByIdOrNr&id=${encodeURIComponent(q.trim())}&result=${ULDK_RESULT}&srid=4326`;
	return parseUldk(await getText(url));
}

/** Działka po pełnym identyfikatorze TERYT, np. 146507_8.0101.12/2 */
export async function parcelById(id: string): Promise<SearchResult | null> {
	const url = `${SERVICES.uldk}?request=GetParcelById&id=${encodeURIComponent(id.trim())}&result=${ULDK_RESULT}&srid=4326`;
	return parseUldk(await getText(url, 30_000))[0] ?? null;
}

/** Działka w klikniętym punkcie (WGS84) albo null, gdy punkt nie leży na działce */
export async function parcelAt(lon: number, lat: number): Promise<SearchResult | null> {
	const url = `${SERVICES.uldk}?request=GetParcelByXY&xy=${lon.toFixed(7)},${lat.toFixed(7)},4326&result=${ULDK_RESULT}&srid=4326`;
	return parseUldk(await getText(url, 30_000))[0] ?? null;
}

interface UugItem {
	city?: string;
	street?: string;
	number?: string;
	code?: string;
	commune?: string;
	county?: string;
	voivodeship?: string;
	x?: string;
	y?: string;
}

export async function searchAddresses(q: string): Promise<SearchResult[]> {
	const data = JSON.parse(await getText(`${SERVICES.uug}?request=GetAddress&address=${encodeURIComponent(q.trim())}`));
	const kind: 'adres' | 'miejscowosc' = data.type === 'city' ? 'miejscowosc' : 'adres';
	const items: UugItem[] = Object.values(data.results ?? {});
	// Miejscowość będąca siedzibą gminy o tej samej nazwie (np. miasto Zakopane) przed wsiami
	if (kind === 'miejscowosc')
		items.sort((a, b) => Number(b.commune === b.city) - Number(a.commune === a.city));
	return items.slice(0, 10).flatMap((it) => {
		const x = Number(it.x);
		const y = Number(it.y);
		if (!Number.isFinite(x) || !Number.isFinite(y)) return [];
		// Adresy w PL-1992 (metry), miejscowości w WGS84 (stopnie)
		const [lon, lat] = Math.abs(x) > 180 ? pl1992ToWgs84(x, y) : [x, y];
		const label =
			kind === 'adres' ? `${(it.street || '').replace(/^ulica /, 'ul. ')} ${it.number || ''}`.trim() : it.city || q;
		const detail = [kind === 'adres' ? `${it.code || ''} ${it.city || ''}`.trim() : '', it.commune ? `gm. ${it.commune}` : '', it.county ? `pow. ${it.county}` : '', it.voivodeship]
			.filter(Boolean)
			.join(', ');
		return [{ kind, label, detail, lon, lat }];
	});
}

export async function search(q: string): Promise<SearchResult[]> {
	const parcelFirst = looksLikeParcel(q);
	const [a, b] = await Promise.allSettled([
		parcelFirst ? searchParcels(q) : searchAddresses(q),
		parcelFirst ? searchAddresses(q) : searchParcels(q)
	]);
	const ok = (r: PromiseSettledResult<SearchResult[]>) => (r.status === 'fulfilled' ? r.value : []);
	return [...ok(a), ...ok(b)].slice(0, 12);
}
