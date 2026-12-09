// Wyszukiwanie według jednostek podziału: województwo → powiat → gmina (jednostka ewidencyjna) → obręb.
// Listy jednostek: PRG (WFS GUGiK, filtr po prefiksie kodu TERYT); zasięgi: ULDK.

import { SERVICES } from './collect';
import { getText } from './net';
import type { Bounds } from './types';

export type UnitLevel = 'wojewodztwo' | 'powiat' | 'gmina' | 'obreb';

export interface Unit {
	/** kod TERYT: 14 · 1465 · 146507_8 · 146507_8.0101 */
	code: string;
	name: string;
}

/** Województwa (TERYT) – stała lista, bez zapytania do usługi */
export const WOJEWODZTWA: Unit[] = [
	['02', 'dolnośląskie'],
	['04', 'kujawsko-pomorskie'],
	['06', 'lubelskie'],
	['08', 'lubuskie'],
	['10', 'łódzkie'],
	['12', 'małopolskie'],
	['14', 'mazowieckie'],
	['16', 'opolskie'],
	['18', 'podkarpackie'],
	['20', 'podlaskie'],
	['22', 'pomorskie'],
	['24', 'śląskie'],
	['26', 'świętokrzyskie'],
	['28', 'warmińsko-mazurskie'],
	['30', 'wielkopolskie'],
	['32', 'zachodniopomorskie']
].map(([code, name]) => ({ code, name }));

/** Warstwa PRG z jednostkami danego poziomu (dzieci jednostki nadrzędnej) */
const CHILD_LAYER: Record<Exclude<UnitLevel, 'wojewodztwo'>, string> = {
	powiat: 'ms:A02_Granice_powiatow',
	gmina: 'ms:A05_Granice_jednostek_ewidencyjnych',
	obreb: 'ms:A06_Granice_obrebow_ewidencyjnych'
};

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s: string) =>
	s.replace(/&(#\d+|amp|lt|gt|quot|apos);/g, (_, e: string) =>
		e.startsWith('#') ? String.fromCharCode(Number(e.slice(1))) : ENTITIES[e]
	);

/** Odpowiedź WFS PRG → lista {kod, nazwa} */
export function parseUnits(xml: string): Unit[] {
	const out: Unit[] = [];
	for (const m of xml.matchAll(/<wfs:member>([\s\S]*?)<\/wfs:member>/g)) {
		const code = /<ms:JPT_KOD_JE>([^<]*)</.exec(m[1])?.[1]?.trim();
		const name = /<ms:JPT_NAZWA_>([^<]*)</.exec(m[1])?.[1]?.trim();
		if (code) out.push({ code, name: decode(name || code) });
	}
	return out;
}

/** Porządek na liście: obręby wg kodu (numery obrębów), pozostałe alfabetycznie */
function sortUnits(level: UnitLevel, units: Unit[]): Unit[] {
	const seen = new Set<string>();
	const unique = units.filter((u) => !seen.has(u.code) && seen.add(u.code));
	return level === 'obreb'
		? unique.sort((a, b) => a.code.localeCompare(b.code, 'pl', { numeric: true }))
		: unique.sort((a, b) => a.name.localeCompare(b.name, 'pl', { numeric: true }));
}

/** Prefiks kodu dzieci: obręby mają kod „jednostka.obręb”, pozostałe dziedziczą prefiks */
export function childPrefix(level: Exclude<UnitLevel, 'wojewodztwo'>, parent: string): string {
	return level === 'obreb' ? `${parent}.` : parent;
}

const cache = new Map<string, Promise<Unit[]>>();

/** Jednostki poziomu `level` w jednostce nadrzędnej o kodzie `parent` */
export function listUnits(level: Exclude<UnitLevel, 'wojewodztwo'>, parent: string): Promise<Unit[]> {
	const key = `${level}:${parent}`;
	let p = cache.get(key);
	if (!p) {
		const filter =
			'<Filter xmlns="http://www.opengis.net/fes/2.0">' +
			'<PropertyIsLike wildCard="*" singleChar="?" escapeChar="!">' +
			`<ValueReference>JPT_KOD_JE</ValueReference><Literal>${childPrefix(level, parent)}*</Literal>` +
			'</PropertyIsLike></Filter>';
		const q = new URLSearchParams({
			SERVICE: 'WFS',
			VERSION: '2.0.0',
			REQUEST: 'GetFeature',
			TYPENAMES: CHILD_LAYER[level],
			// bez geometrii – tylko kody i nazwy
			PROPERTYNAME: 'ms:JPT_KOD_JE,ms:JPT_NAZWA_',
			FILTER: filter
		});
		p = getText(`${SERVICES.prgGranice}?${q}`, 30_000).then((xml) => sortUnits(level, parseUnits(xml)));
		// błąd nie zostaje w pamięci – kolejna próba pyta usługę ponownie
		p.catch(() => cache.delete(key));
		cache.set(key, p);
	}
	return p;
}

const EXTENT_REQUEST: Record<UnitLevel, string> = {
	wojewodztwo: 'GetVoivodeshipById',
	powiat: 'GetCountyById',
	gmina: 'GetCommuneById',
	obreb: 'GetRegionById'
};

/** Zasięg jednostki w WGS84 (ULDK) – do przybliżenia mapy */
export async function unitExtent(level: UnitLevel, code: string): Promise<Bounds | null> {
	const url = `${SERVICES.uldk}?request=${EXTENT_REQUEST[level]}&id=${encodeURIComponent(code)}&result=geom_extent&srid=4326`;
	return parseExtent(await getText(url, 30_000));
}

/** „0\nzachód,południe,wschód,północ” → Bounds */
export function parseExtent(text: string): Bounds | null {
	const lines = text.trim().split(/\r?\n/);
	if (lines[0]?.trim() !== '0' || !lines[1]) return null;
	const v = lines[1].split(',').map(Number);
	if (v.length !== 4 || v.some((n) => !Number.isFinite(n))) return null;
	const [west, south, east, north] = v;
	return { west, south, east, north };
}
