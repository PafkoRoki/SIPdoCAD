// Generator obrazu podglądu strony (static/og-image.jpg) z PRAWDZIWYCH danych GUGiK.
// Rysuje arkusz A3 poziomo 1:500 tak, jak eksport DXF: działki, budynki, ulice, warstwice,
// wybrana działka (linia przerywana + kropki w narożach), krzyż w środku arkusza,
// strzałka północy POLNOC i pas opisu.
//
// Uruchomienie (Git Bash, z katalogu sip-do-cad) – obecny obraz: Kraków, działka 808/5 obr. K-2:
//   VITE_PROXY_URL=https://sip-do-cad-proxy.pafko-roki.workers.dev OG_LONLAT=19.8960,50.0790 //   OG_OUT=og.svg npx vitest run --config tools/vitest.og.config.ts og-image.gen
// Następnie SVG → JPG 1200×630, np.:
//   chrome --headless=new --window-size=1200,630 --screenshot=og.png file:///…/og.svg

import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { collect } from '../src/lib/gugik/collect';
import { parcelAt, parcelById } from '../src/lib/gugik/search';
import { labelPoint } from '../src/lib/gugik/dxf';
import { sheetBounds, sheetLabel, type SheetOptions } from '../src/lib/gugik/sheet';
import { NORTH_ARROW, NORTH_ARROW_HEIGHT } from '../src/lib/gugik/northArrow';
import type { Polygon, Ring, XY } from '../src/lib/gugik/types';

const PARCEL = process.env.OG_PARCEL || '';
/** alternatywnie punkt "lon,lat" – działka pod tym punktem */
const LONLAT = process.env.OG_LONLAT || '';
const SCALE = 500 as const;
const SHEET: SheetOptions = { format: 'A3', orientation: 'poziom' };
const W = 1200;
const H = 630;

const C = {
	bg: '#f6f6f3',
	paper: '#ffffff',
	ink: '#14161a',
	parcel: '#2f6fe4',
	building: '#d33a2c',
	hatch: '#d33a2c',
	street: '#9aa1ab',
	contour: '#1d7a46',
	selected: '#d33a2c'
};

it('og-image', { timeout: 300_000 }, async () => {
	const [lon, lat] = LONLAT.split(',').map(Number);
	const p = PARCEL ? await parcelById(PARCEL) : await parcelAt(lon, lat);
	if (!p?.geometry) throw new Error('nie znaleziono działki ' + PARCEL);
	const data = await collect({
		bounds: sheetBounds([p.lon, p.lat], SHEET, SCALE),
		layers: ['dzialki', 'budynki', 'ulice', 'warstwice'],
		crs: 'pl2000',
		origin: 'global',
		scale: SCALE,
		hatchBuildings: true,
		buildings3d: false,
		floorHeight: 3,
		contourInterval: 0,
		sheet: SHEET,
		northArrow: true,
		selectedParcel: p.geometry
	});
	const sh = data.sheet!;
	const mmM = sh.mm; // metry terenu na 1 mm papieru

	// Papier wyśrodkowany na obrazie, z marginesem
	const [pw, ph] = [sh.paper[2] - sh.paper[0], sh.paper[3] - sh.paper[1]];
	const k = Math.min((W - 80) / pw, (H - 50) / ph); // px na metr
	const ox = (W - pw * k) / 2;
	const oy = (H - ph * k) / 2;
	const X = (e: number) => ox + (e - sh.paper[0]) * k;
	const Y = (n: number) => oy + (sh.paper[3] - n) * k;
	const px = (q: XY) => `${X(q[0]).toFixed(1)},${Y(q[1]).toFixed(1)}`;
	const mm = (v: number) => v * mmM * k; // mm papieru → px
	const ring = (r: Ring, close = true) => 'M' + r.map(px).join('L') + (close ? 'Z' : '');
	const polys = (ps: Polygon[]) => ps.map((p) => p.map((r) => ring(r)).join('')).join('');
	const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
	const rect = (r: number[]) =>
		`x="${X(r[0]).toFixed(1)}" y="${Y(r[3]).toFixed(1)}" width="${((r[2] - r[0]) * k).toFixed(1)}" height="${((r[3] - r[1]) * k).toFixed(1)}"`;

	const out: string[] = [];
	out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`);
	out.push(`<defs>
<pattern id="h" width="${mm(1.2)}" height="${mm(1.2)}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="${mm(1.2)}" stroke="${C.hatch}" stroke-width="0.7" stroke-opacity="0.6"/></pattern>
<clipPath id="d"><rect ${rect(sh.drawing)}/></clipPath>
<filter id="sh" x="-5%" y="-5%" width="110%" height="110%"><feDropShadow dx="0" dy="6" stdDeviation="10" flood-opacity="0.12"/></filter>
</defs>`);
	out.push(`<rect width="${W}" height="${H}" fill="${C.bg}"/>`);
	out.push(`<rect ${rect(sh.paper)} fill="${C.paper}" filter="url(#sh)"/>`);

	// --- Rysunek (przycięty do pola rysunku) ---
	out.push(`<g clip-path="url(#d)" stroke-linejoin="round" stroke-linecap="round">`);
	if (data.contours.length) {
		const main = data.contourInterval * 5;
		out.push(`<g fill="none" stroke="${C.contour}" stroke-opacity="0.3">`);
		for (const c of data.contours) {
			const isMain = Math.abs(c.level / main - Math.round(c.level / main)) < 1e-6;
			out.push(`<path d="${ring(c.points, false)}" stroke-width="${isMain ? 1.4 : 0.7}"/>`);
		}
		out.push('</g>');
	}
	out.push(`<g fill="none" stroke="${C.street}" stroke-width="0.8" stroke-dasharray="6 3 1 3">`);
	for (const s of data.streets) for (const part of s.parts) out.push(`<path d="${ring(part, false)}"/>`);
	out.push('</g>');
	out.push(`<g fill="none" stroke="${C.parcel}" stroke-width="1">`);
	for (const f of data.parcels) out.push(`<path d="${polys(f.polygons)}"/>`);
	out.push('</g>');
	out.push(`<g fill="url(#h)" stroke="${C.building}" stroke-width="1.3" fill-rule="evenodd">`);
	for (const f of data.buildings) out.push(`<path d="${polys(f.polygons)}"/>`);
	out.push('</g>');
	// numery działek (2 mm na wydruku)
	out.push(
		`<g fill="${C.parcel}" font-family="Segoe UI, Arial, sans-serif" font-size="${mm(2).toFixed(1)}" text-anchor="middle" dominant-baseline="middle">`
	);
	for (const f of data.parcels) {
		const nr = f.props.NUMER_DZIALKI;
		if (!nr || !f.polygons.length) continue;
		const big = f.polygons.reduce((m, q) => (q[0].length > m[0].length ? q : m));
		const [x, y] = labelPoint(big);
		out.push(`<text x="${X(x).toFixed(1)}" y="${Y(y).toFixed(1)}">${esc(nr)}</text>`);
	}
	out.push('</g>');
	// nazwy ulic – w środku najdłuższego odcinka, wzdłuż osi
	out.push(
		`<g fill="#5d646e" font-family="Segoe UI, Arial, sans-serif" font-size="${mm(2.4).toFixed(1)}" text-anchor="middle" dominant-baseline="middle" font-style="italic">`
	);
	const [d0, d1, d2, d3] = sh.drawing;
	for (const s of data.streets) {
		if (!s.name) continue;
		let best: [XY, XY] | null = null;
		let bl = 0;
		for (const part of s.parts)
			for (let i = 1; i < part.length; i++) {
				const a = part[i - 1], b = part[i];
				const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
				const m: XY = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
				const inside = m[0] > d0 + 15 * mmM && m[0] < d2 - 15 * mmM && m[1] > d1 + 5 * mmM && m[1] < d3 - 5 * mmM;
				if (inside && l > bl) [best, bl] = [[a, b], l];
			}
		if (!best || bl < 25 * mmM) continue;
		const [a, b] = best;
		let ang = (-Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
		if (ang > 90) ang -= 180;
		if (ang < -90) ang += 180;
		const cx = X((a[0] + b[0]) / 2), cy = Y((a[1] + b[1]) / 2);
		out.push(
			`<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" transform="rotate(${ang.toFixed(1)} ${cx.toFixed(1)} ${cy.toFixed(1)})" stroke="#fff" stroke-width="3" paint-order="stroke">${esc(s.name)}</text>`
		);
	}
	out.push('</g>');
	// wybrana działka: linia przerywana 4/2 mm, kropki w narożach
	if (data.selectedParcel.length) {
		out.push(
			`<path d="${polys(data.selectedParcel)}" fill="${C.selected}" fill-opacity="0.06" stroke="${C.selected}" stroke-width="2.6" stroke-dasharray="${mm(4).toFixed(1)} ${mm(2).toFixed(1)}" stroke-linecap="butt"/>`
		);
		out.push(`<g fill="${C.selected}">`);
		for (const poly of data.selectedParcel)
			for (const r of poly) for (const q of r) out.push(`<circle cx="${X(q[0]).toFixed(1)}" cy="${Y(q[1]).toFixed(1)}" r="3.6"/>`);
		out.push('</g>');
	}
	out.push('</g>');

	// --- Krzyż w środku pola rysunku (±5 mm) ---
	const cx = X((d0 + d2) / 2), cy = Y((d1 + d3) / 2);
	out.push(
		`<g stroke="${C.selected}" stroke-width="2"><line x1="${cx - mm(5)}" y1="${cy}" x2="${cx + mm(5)}" y2="${cy}"/><line x1="${cx}" y1="${cy - mm(5)}" x2="${cx}" y2="${cy + mm(5)}"/></g>`
	);

	// --- Strzałka północy POLNOC: 18 mm, prawy górny róg pola rysunku, obrót o zbieżność ---
	const s = mm(18) / NORTH_ARROW_HEIGHT;
	const at = [X(d2 - 14 * mmM), Y(d3 - 14 * mmM)];
	const A = (q: XY) => `${(q[0] * s).toFixed(2)},${(-q[1] * s).toFixed(2)}`;
	const arc = NORTH_ARROW.arc;
	const pt = (deg: number): XY => [arc.radius * Math.cos((deg * Math.PI) / 180), arc.radius * Math.sin((deg * Math.PI) / 180)];
	const sweep = (arc.end - arc.start + 360) % 360;
	out.push(`<g transform="translate(${at[0].toFixed(1)} ${at[1].toFixed(1)}) rotate(${(-data.northRotation).toFixed(3)})">`);
	out.push(`<rect x="${-mm(13)}" y="${-mm(9)}" width="${mm(26)}" height="${mm(20)}" fill="#fff" fill-opacity="0.85"/>`);
	out.push(`<g fill="none" stroke="${C.ink}" stroke-width="1.6">`);
	for (const [a, b] of NORTH_ARROW.lines) out.push(`<path d="M${A(a)}L${A(b)}"/>`);
	out.push(
		`<path d="M${A(pt(arc.start))}A${(arc.radius * s).toFixed(2)},${(arc.radius * s).toFixed(2)} 0 ${sweep > 180 ? 1 : 0} 0 ${A(pt(arc.end))}"/>`
	);
	out.push('</g>');
	for (const r of NORTH_ARROW.fill) out.push(`<path d="M${r.map(A).join('L')}Z" fill="${C.ink}" stroke="${C.ink}" stroke-width="0.6"/>`);
	out.push('</g>');

	// --- Ramka arkusza i pas opisu ---
	out.push(`<rect ${rect(sh.paper)} fill="none" stroke="#c9ccd1" stroke-width="0.8"/>`);
	out.push(`<rect ${rect(sh.frame)} fill="none" stroke="${C.ink}" stroke-width="${mm(0.5).toFixed(2)}"/>`);
	out.push(
		`<line x1="${X(sh.legend[0])}" y1="${Y(sh.legend[3])}" x2="${X(sh.legend[2])}" y2="${Y(sh.legend[3])}" stroke="${C.ink}" stroke-width="1"/>`
	);
	const lx = X(sh.legend[0] + 4 * mmM);
	const top = sh.legend[3];
	const t = (x: number, n: number, size: number, txt: string, weight = 400, fill = C.ink) =>
		`<text x="${x.toFixed(1)}" y="${Y(n).toFixed(1)}" font-family="Segoe UI, Arial, sans-serif" font-size="${mm(size).toFixed(1)}" font-weight="${weight}" fill="${fill}">${esc(txt)}</text>`;
	out.push(t(lx, top - 6 * mmM, 3.5, `Skala 1:${SCALE}`, 700));
	out.push(t(lx, top - 11 * mmM, 2, `${sheetLabel(SHEET)} · SIP do CAD`, 600, '#4a5059'));
	const rx = X(sh.legend[0] + (sh.legend[2] - sh.legend[0]) * 0.32);
	const info = [
		'Źródło: Główny Urząd Geodezji i Kartografii – EGiB, PRG, NMT',
		`Układ: ${data.crsName}; X = wschód (E), Y = północ (N); wysokości PL-EVRF2007-NH`,
		data.contours.length ? `Warstwice co ${data.contourInterval} m` : 'Współrzędne globalne',
		`Działka ${p.label} · ${data.parcels.length} działek, ${data.buildings.length} budynków`
	];
	info.forEach((s, i) => out.push(t(rx, top - 3.6 * mmM - i * 2.6 * mmM, 1.6, s, 400, '#4a5059')));
	out.push('</svg>');

	const file = process.env.OG_OUT || 'og-image.svg';
	writeFileSync(file, out.join('\n'));
	writeFileSync(file + '.txt', `zapisano ${file}: ${data.parcels.length} działek, ${data.buildings.length} budynków, ${data.streets.length} ulic, ${data.contours.length} warstwic; ostrzeżenia: ${data.warnings.join(' | ') || '–'}; działka ${p.label}`);
});
