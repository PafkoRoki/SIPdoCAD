// Warstwice z siatki NMT: parser Arc/Info ASCII Grid + marching squares + łączenie odcinków

import type { ContourLine, ElevationGrid, XY } from './types';

/**
 * Parsuje Arc/Info ASCII Grid. Usługa WCS GUGiK zwraca go w kopercie multipart –
 * nagłówek siatki wyszukujemy od słowa „ncols”.
 */
export function parseAsciiGrid(text: string): ElevationGrid {
	const start = text.search(/\bncols\b/i);
	if (start < 0) throw new Error('Brak siatki NMT w odpowiedzi usługi');
	const body = text.slice(start);
	const header: Record<string, number> = {};
	let pos = 0;
	const lineRe = /^\s*([a-zA-Z_]+)\s+(-?[\d.eE+-]+)\s*$/;
	const lines = body.split(/\r?\n/);
	let li = 0;
	for (; li < lines.length; li++) {
		const m = lineRe.exec(lines[li]);
		if (!m) break;
		header[m[1].toLowerCase()] = Number(m[2]);
		pos += lines[li].length + 1;
	}
	const ncols = header.ncols;
	const nrows = header.nrows;
	const cellsize = header.cellsize;
	if (!ncols || !nrows || !cellsize) throw new Error('Niepoprawny nagłówek siatki NMT');
	const xll = header.xllcorner ?? header.xllcenter - cellsize / 2;
	const yll = header.yllcorner ?? header.yllcenter - cellsize / 2;

	const values = new Float32Array(ncols * nrows);
	let k = 0;
	for (; li < lines.length && k < values.length; li++) {
		const line = lines[li];
		if (line.startsWith('--')) break; // koniec części multipart
		for (const tok of line.trim().split(/\s+/)) {
			if (tok === '') continue;
			values[k++] = Number(tok);
			if (k >= values.length) break;
		}
	}
	if (k < values.length) throw new Error(`Siatka NMT niekompletna (${k}/${values.length})`);
	return { ncols, nrows, xll, yll, cellsize, nodata: header.nodata_value ?? null, values };
}

/** Automatyczne cięcie warstwic wg deniwelacji terenu (ok. 15–40 poziomów) */
export function autoInterval(min: number, max: number): number {
	const range = max - min;
	for (const step of [0.5, 1, 2, 5, 10, 20, 50]) if (range / step <= 40) return step;
	return 100;
}

export function gridStats(g: ElevationGrid): { min: number; max: number } {
	let min = Infinity;
	let max = -Infinity;
	for (const v of g.values) {
		if (g.nodata !== null && v === g.nodata) continue;
		if (!Number.isFinite(v)) continue;
		if (v < min) min = v;
		if (v > max) max = v;
	}
	return { min, max };
}

/** Upraszczanie linii (Douglas–Peucker) */
export function simplify(points: XY[], tol: number): XY[] {
	if (points.length < 3) return points;
	const keep = new Uint8Array(points.length);
	keep[0] = keep[points.length - 1] = 1;
	const stack: [number, number][] = [[0, points.length - 1]];
	const t2 = tol * tol;
	while (stack.length) {
		const [a, b] = stack.pop()!;
		const [ax, ay] = points[a];
		const [bx, by] = points[b];
		const dx = bx - ax;
		const dy = by - ay;
		const len2 = dx * dx + dy * dy;
		let maxD = -1;
		let idx = -1;
		for (let i = a + 1; i < b; i++) {
			const [px, py] = points[i];
			let d: number;
			if (len2 === 0) d = (px - ax) ** 2 + (py - ay) ** 2;
			else {
				const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
				d = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2;
			}
			if (d > maxD) {
				maxD = d;
				idx = i;
			}
		}
		if (maxD > t2 && idx > 0) {
			keep[idx] = 1;
			stack.push([a, idx], [idx, b]);
		}
	}
	return points.filter((_, i) => keep[i]);
}

/**
 * Warstwice metodą marching squares na środkach komórek siatki.
 * Zwraca linie we współrzędnych siatki (ten sam układ co nagłówek: E, N).
 */
export function contourGrid(g: ElevationGrid, interval: number): ContourLine[] {
	const { ncols, nrows, cellsize, values } = g;
	const { min, max } = gridStats(g);
	if (!Number.isFinite(min) || interval <= 0) return [];

	// Środek komórki (kolumna c, wiersz r liczony od północy)
	const X = (c: number) => g.xll + (c + 0.5) * cellsize;
	const Y = (r: number) => g.yll + (nrows - r - 0.5) * cellsize;
	const val = (r: number, c: number) => {
		const v = values[r * ncols + c];
		return g.nodata !== null && v === g.nodata ? NaN : v;
	};

	const out: ContourLine[] = [];
	const first = Math.ceil(min / interval) * interval;

	for (let level = first; level <= max; level += interval) {
		const lv = Math.round(level * 1000) / 1000;
		// Odcinki jako pary kluczy krawędzi – klucz jednoznacznie opisuje punkt na krawędzi siatki
		const pts = new Map<string, XY>();
		const adj = new Map<string, string[]>();
		const link = (a: string, b: string) => {
			(adj.get(a) ?? adj.set(a, []).get(a)!).push(b);
			(adj.get(b) ?? adj.set(b, []).get(b)!).push(a);
		};
		// Punkt przecięcia na krawędzi poziomej (r, c)-(r, c+1) lub pionowej (r, c)-(r+1, c)
		const edgePoint = (r1: number, c1: number, r2: number, c2: number): string => {
			const key = r1 === r2 ? `h${r1}_${c1}` : `v${r1}_${c1}`;
			if (!pts.has(key)) {
				const v1 = val(r1, c1);
				const v2 = val(r2, c2);
				const t = v1 === v2 ? 0.5 : (lv - v1) / (v2 - v1);
				pts.set(key, [X(c1) + (X(c2) - X(c1)) * t, Y(r1) + (Y(r2) - Y(r1)) * t]);
			}
			return key;
		};

		for (let r = 0; r < nrows - 1; r++) {
			for (let c = 0; c < ncols - 1; c++) {
				const tl = val(r, c);
				const tr = val(r, c + 1);
				const br = val(r + 1, c + 1);
				const bl = val(r + 1, c);
				if (Number.isNaN(tl + tr + br + bl)) continue;
				const idx =
					(tl >= lv ? 8 : 0) | (tr >= lv ? 4 : 0) | (br >= lv ? 2 : 0) | (bl >= lv ? 1 : 0);
				if (idx === 0 || idx === 15) continue;
				const T = () => edgePoint(r, c, r, c + 1);
				const R = () => edgePoint(r, c + 1, r + 1, c + 1);
				const B = () => edgePoint(r + 1, c, r + 1, c + 1);
				const L = () => edgePoint(r, c, r + 1, c);
				const center = (tl + tr + br + bl) / 4;
				switch (idx) {
					case 1: case 14: link(L(), B()); break;
					case 2: case 13: link(B(), R()); break;
					case 3: case 12: link(L(), R()); break;
					case 4: case 11: link(T(), R()); break;
					case 6: case 9: link(T(), B()); break;
					case 7: case 8: link(L(), T()); break;
					case 5: // siodło: rozstrzygnięcie wg średniej
						if (center >= lv) { link(L(), T()); link(B(), R()); }
						else { link(L(), B()); link(T(), R()); }
						break;
					case 10:
						if (center >= lv) { link(T(), R()); link(L(), B()); }
						else { link(L(), T()); link(B(), R()); }
						break;
				}
			}
		}

		// Składanie odcinków w linie: zaczynamy od końców (stopień 1), potem pętle zamknięte
		const used = new Set<string>();
		const edgeKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
		const walk = (startKey: string): XY[] => {
			const line: XY[] = [pts.get(startKey)!];
			let cur = startKey;
			for (;;) {
				const next = (adj.get(cur) ?? []).find((n) => !used.has(edgeKey(cur, n)));
				if (!next) break;
				used.add(edgeKey(cur, next));
				line.push(pts.get(next)!);
				cur = next;
			}
			return line;
		};
		const order = [...adj.keys()].sort((a, b) => adj.get(a)!.length - adj.get(b)!.length);
		for (const k of order) {
			while ((adj.get(k) ?? []).some((n) => !used.has(edgeKey(k, n)))) {
				const line = walk(k);
				if (line.length >= 2) out.push({ level: lv, points: line });
			}
		}
	}
	return out;
}
