// Parser odpowiedzi WFS 2.0 (GML 3.2) z usług GUGiK – bez zależności, działa w Node.
// Obsługuje płaskie schematy MapServera (EGiB: prefiks ms:) i GeoServera (PRG: adresyUlice:).
// Polskie układy (EPSG:2176–2180) w GML mają kolejność osi N, E – zamieniamy na [E, N].

import type { Feature, Polygon, Ring, XY } from './types';

const ENTITIES: Record<string, string> = {
	'&amp;': '&',
	'&lt;': '<',
	'&gt;': '>',
	'&quot;': '"',
	'&apos;': "'"
};

export function decodeXml(s: string): string {
	return s
		.replace(/&(amp|lt|gt|quot|apos);/g, (m) => ENTITIES[m])
		.replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
		.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)));
}

/** "N E N E ..." → [[E, N], ...]; bez zdublowanego punktu zamykającego */
export function parseCoords(text: string, dim = 2): Ring {
	const v = text.trim().split(/\s+/).map(Number);
	const out: Ring = [];
	for (let i = 0; i + 1 < v.length; i += dim) {
		if (Number.isFinite(v[i]) && Number.isFinite(v[i + 1])) out.push([v[i + 1], v[i]]);
	}
	if (out.length > 1) {
		const a = out[0];
		const b = out[out.length - 1];
		if (a[0] === b[0] && a[1] === b[1]) out.pop();
	}
	return out;
}

function dimOf(attrs: string): number {
	const m = /srsDimension="(\d)"/.exec(attrs);
	return m ? Number(m[1]) : 2;
}

function parsePolygons(xml: string): Polygon[] {
	const polys: Polygon[] = [];
	for (const poly of xml.match(/<gml:Polygon\b[\s\S]*?<\/gml:Polygon>/g) ?? []) {
		const rings: Polygon = [];
		const re =
			/<gml:(exterior|interior)>\s*<gml:LinearRing[^>]*>\s*<gml:posList([^>]*)>([^<]*)<\/gml:posList>/g;
		let m: RegExpExecArray | null;
		while ((m = re.exec(poly))) {
			const ring = parseCoords(m[3], dimOf(m[2]));
			if (ring.length < 3) continue;
			if (m[1] === 'exterior') rings.unshift(ring);
			else rings.push(ring);
		}
		if (rings.length) polys.push(rings);
	}
	return polys;
}

/** Linie: LineString i segmenty krzywych (LineStringSegment) – poza pierścieniami poligonów */
function parseLines(xml: string): Ring[] {
	const lines: Ring[] = [];
	const re = /<gml:(LineString|LineStringSegment)\b[^>]*>\s*<gml:posList([^>]*)>([^<]*)<\/gml:posList>/g;
	for (const m of xml.matchAll(re)) {
		const v = m[3].trim().split(/\s+/).map(Number);
		const dim = dimOf(m[2]);
		const line: Ring = [];
		for (let i = 0; i + 1 < v.length; i += dim) line.push([v[i + 1], v[i]]);
		if (line.length >= 2) lines.push(line);
	}
	return lines;
}

function parsePoints(xml: string): XY[] {
	const pts: XY[] = [];
	for (const m of xml.matchAll(/<gml:Point\b[^>]*>\s*<gml:pos([^>]*)>([^<]*)<\/gml:pos>/g)) {
		const p = parseCoords(m[2], dimOf(m[1]));
		if (p.length) pts.push(p[0]);
	}
	return pts;
}

export interface WfsPage {
	features: Feature[];
	numberReturned: number;
	hasNext: boolean;
	exception?: string;
}

/** Jedna strona odpowiedzi WFS GetFeature */
export function parseWfs(xml: string): WfsPage {
	const exc = /<ows:ExceptionText>([\s\S]*?)<\/ows:ExceptionText>/.exec(xml);
	if (exc) return { features: [], numberReturned: 0, hasNext: false, exception: decodeXml(exc[1]).trim() };

	const features: Feature[] = [];
	for (const mm of xml.matchAll(/<wfs:member>([\s\S]*?)<\/wfs:member>/g)) {
		const body = mm[1];
		const props: Record<string, string> = {};
		// Proste atrybuty <prefiks:NAZWA>wartość</prefiks:NAZWA> (bez gml:)
		for (const pm of body.matchAll(/<(\w+):([A-Za-z0-9_]+)>([^<]*)<\/\1:\2>/g)) {
			if (pm[1] === 'gml') continue;
			props[pm[2]] = decodeXml(pm[3]).trim();
		}
		// Odnośniki do list kodowych (np. klasa pokrycia terenu INSPIRE) – ostatni człon adresu
		const hrefs = [...body.matchAll(/xlink:href="([^"]+)"/g)].map((h) => h[1].split('/').pop()!);
		if (hrefs.length) props.HREFS = hrefs.join(',');
		const gid = /gml:id="([^"]+)"/.exec(body);
		const polygons = parsePolygons(body);
		const lines = parseLines(body);
		const points = polygons.length || lines.length ? [] : parsePoints(body);
		if (!polygons.length && !lines.length && !points.length) continue;
		features.push({
			id: props.ID_DZIALKI || props.ID_BUDYNKU || props.ID_IIP || props.localId || (gid ? gid[1] : ''),
			props,
			polygons,
			lines,
			points
		});
	}

	const nr = /numberReturned="(\d+)"/.exec(xml);
	return {
		features,
		numberReturned: nr ? Number(nr[1]) : features.length,
		hasNext: /\snext="/.test(xml)
	};
}
