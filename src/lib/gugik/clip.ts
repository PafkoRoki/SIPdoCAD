// Przycinanie geometrii do prostokąta obszaru eksportu.
// Usługi zwracają całe obiekty (np. oś ulicy na kilka km, obszar chroniony na pół województwa),
// a w pliku CAD potrzebny jest tylko fragment w ramce.

import type { Polygon, Ring, XY } from './types';

export type Rect = [number, number, number, number]; // [minE, minN, maxE, maxN]

/** Sutherland–Hodgman: pierścień poligonu przycięty do prostokąta (może zwrócić pusty) */
export function clipRing(ring: Ring, [x0, y0, x1, y1]: Rect): Ring {
	const edges: [(p: XY) => boolean, (a: XY, b: XY) => XY][] = [
		[(p) => p[0] >= x0, (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])]],
		[(p) => p[0] <= x1, (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])]],
		[(p) => p[1] >= y0, (a, b) => [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1]), y0]],
		[(p) => p[1] <= y1, (a, b) => [a[0] + ((b[0] - a[0]) * (y1 - a[1])) / (b[1] - a[1]), y1]]
	];
	let out = ring;
	for (const [inside, cross] of edges) {
		if (!out.length) break;
		const input = out;
		out = [];
		for (let i = 0; i < input.length; i++) {
			const cur = input[i];
			const prev = input[(i + input.length - 1) % input.length];
			const cIn = inside(cur);
			const pIn = inside(prev);
			if (cIn) {
				if (!pIn) out.push(cross(prev, cur));
				out.push(cur);
			} else if (pIn) out.push(cross(prev, cur));
		}
	}
	return out.length >= 3 ? out : [];
}

/** Poligon (z otworami) przycięty do prostokąta; null gdy poza ramką */
export function clipPolygon(poly: Polygon, rect: Rect): Polygon | null {
	const outer = clipRing(poly[0], rect);
	if (!outer.length) return null;
	const holes = poly.slice(1).map((h) => clipRing(h, rect)).filter((h) => h.length);
	return [outer, ...holes];
}

/** Liang–Barsky dla jednego odcinka; zwraca przycięty odcinek albo null */
function clipSegment(a: XY, b: XY, [x0, y0, x1, y1]: Rect): [XY, XY] | null {
	const dx = b[0] - a[0];
	const dy = b[1] - a[1];
	let t0 = 0;
	let t1 = 1;
	const checks: [number, number][] = [
		[-dx, a[0] - x0],
		[dx, x1 - a[0]],
		[-dy, a[1] - y0],
		[dy, y1 - a[1]]
	];
	for (const [p, q] of checks) {
		if (p === 0) {
			if (q < 0) return null;
		} else {
			const t = q / p;
			if (p < 0) {
				if (t > t1) return null;
				if (t > t0) t0 = t;
			} else {
				if (t < t0) return null;
				if (t < t1) t1 = t;
			}
		}
	}
	return [
		[a[0] + t0 * dx, a[1] + t0 * dy],
		[a[0] + t1 * dx, a[1] + t1 * dy]
	];
}

/** Linia przycięta do prostokąta – może rozpaść się na kilka fragmentów */
export function clipLine(line: Ring, rect: Rect): Ring[] {
	const parts: Ring[] = [];
	let cur: Ring = [];
	for (let i = 0; i + 1 < line.length; i++) {
		const seg = clipSegment(line[i], line[i + 1], rect);
		if (!seg) {
			if (cur.length >= 2) parts.push(cur);
			cur = [];
			continue;
		}
		const [a, b] = seg;
		const last = cur[cur.length - 1];
		if (last && last[0] === a[0] && last[1] === a[1]) cur.push(b);
		else {
			if (cur.length >= 2) parts.push(cur);
			cur = [a, b];
		}
		// odcinek wychodzi z ramki – kończymy fragment
		if (b[0] !== line[i + 1][0] || b[1] !== line[i + 1][1]) {
			parts.push(cur);
			cur = [];
		}
	}
	if (cur.length >= 2) parts.push(cur);
	return parts;
}

/** Granica poligonu (obrys zamknięty) jako linie przycięte do ramki */
export function clipBoundary(poly: Polygon, rect: Rect): Ring[] {
	return poly.flatMap((ring) => clipLine([...ring, ring[0]], rect));
}

/** Czy prostokąty się przecinają (szybkie odrzucenie) */
export function bboxOf(points: XY[]): Rect {
	let x0 = Infinity,
		y0 = Infinity,
		x1 = -Infinity,
		y1 = -Infinity;
	for (const [x, y] of points) {
		if (x < x0) x0 = x;
		if (y < y0) y0 = y;
		if (x > x1) x1 = x;
		if (y > y1) y1 = y;
	}
	return [x0, y0, x1, y1];
}
