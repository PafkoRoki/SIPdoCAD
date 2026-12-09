import { describe, expect, it } from 'vitest';
import { drawingSizeM, paperMM, sheetBounds, sheetLayout, MARGIN_MM, LEGEND_MM } from './sheet';
import { parseSheet, fromQuery, toQuery, DEFAULT_OPTIONS } from './request';
import { toDxf } from './dxf';
import { parseWfs } from './gml';
import { boundsSizeMeters } from './crs';
import type { CollectedData, ExportOptions } from './types';

describe('Arkusz', () => {
	it('wymiary papieru i pola rysunku', () => {
		expect(paperMM({ format: 'A3', orientation: 'poziom' })).toEqual([420, 297]);
		expect(paperMM({ format: 'A4', orientation: 'pion' })).toEqual([210, 297]);
		// A3 poziomo 1:500: (420-20) × (297-20-14) mm → 200 × 131,5 m
		const [w, h] = drawingSizeM({ format: 'A3', orientation: 'poziom' }, 500);
		expect(w).toBeCloseTo(200);
		expect(h).toBeCloseTo(131.5);
	});
	it('układ arkusza wokół środka', () => {
		const l = sheetLayout([1000, 2000], { format: 'A4', orientation: 'pion' }, 1000);
		expect((l.drawing[0] + l.drawing[2]) / 2).toBeCloseTo(1000);
		expect((l.drawing[1] + l.drawing[3]) / 2).toBeCloseTo(2000);
		expect(l.frame[1]).toBeCloseTo(l.drawing[1] - LEGEND_MM);
		expect(l.paper[0]).toBeCloseTo(l.frame[0] - MARGIN_MM);
		expect(l.paper[2] - l.paper[0]).toBeCloseTo(210); // 210 mm × 1 m/mm
	});
	it('prostokąt WGS84 z zapasem obejmuje pole rysunku', () => {
		const b = sheetBounds([21, 52.2], { format: 'A3', orientation: 'poziom' }, 500);
		const { width, height } = boundsSizeMeters(b);
		expect(width).toBeGreaterThan(200);
		expect(height).toBeGreaterThan(131.5);
	});
	it('parametry zapytania', () => {
		expect(parseSheet('A3-poziom')).toEqual({ format: 'A3', orientation: 'poziom' });
		expect(parseSheet('A5-pion')).toBeNull();
		const o = fromQuery(
			toQuery({
				...DEFAULT_OPTIONS,
				bounds: { west: 21.01, south: 52.229, east: 21.014, north: 52.231 },
				scale: 250,
				sheet: { format: 'A4', orientation: 'pion' },
				northArrow: false
			})
		) as ExportOptions;
		expect(o.scale).toBe(250);
		expect(o.sheet).toEqual({ format: 'A4', orientation: 'pion' });
		expect(o.northArrow).toBe(false);
	});
});

describe('DXF z arkuszem', () => {
	const sheet = sheetLayout([50, 50], { format: 'A4', orientation: 'poziom' }, 250);
	const building = (id: string, x: number) =>
		`<wfs:member><ms:budynki gml:id="${id}"><ms:geom><gml:Polygon gml:id="p${id}"><gml:exterior><gml:LinearRing><gml:posList>40 ${x} 40 ${x + 10} 50 ${x + 10} 50 ${x} 40 ${x}</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon></ms:geom><ms:RODZAJ>m</ms:RODZAJ><ms:KONDYGNACJE_NADZIEMNE>2</ms:KONDYGNACJE_NADZIEMNE></ms:budynki></wfs:member>`;
	const data: CollectedData = {
		epsg: 2178,
		crsName: 'PL-2000 strefa 7 (EPSG:2178)',
		extent: sheet.drawing,
		parcels: [],
		// jeden budynek w ramce, jeden daleko poza nią
		buildings: parseWfs(building('w', 45) + building('poza', 5000)).features,
		addresses: [],
		contours: [{ level: 100, points: [[-500, 50], [500, 50]] }],
		contourInterval: 1,
		streets: [],
		districts: [],
		landcover: [],
		nature: [],
		monuments: [],
		terrain: null,
		buildingBase: null,
		sheet,
		selectedParcel: [],
		northRotation: 1.25,
		warnings: [],
		fetchedAt: '2026-12-08T00:00:00.000Z'
	};
	const opts: ExportOptions = {
		...DEFAULT_OPTIONS,
		bounds: { west: 0, south: 0, east: 0, north: 0 },
		scale: 250,
		sheet: { format: 'A4', orientation: 'poziom' }
	};

	it('ramka, pas opisu, strzałka północy i przycięcie', () => {
		const { dxf, stats } = toDxf(data, opts);
		for (const t of ['ARKUSZ_FORMAT', 'ARKUSZ_RAMKA', 'ARKUSZ_OPIS', 'ARKUSZ_SRODEK', 'POLNOC', 'Skala 1:250', 'A4 poziomo']) expect(dxf).toContain(t);
		expect(dxf).toMatch(/\nINSERT\n/);
		// obrót strzałki o zbieżność południków (kod 50 w INSERT)
		expect(dxf).toMatch(/\n2\nPOLNOC\n[\s\S]*?\n50\n1\.25\n/);
		expect(stats.buildings).toBe(1);
		expect(dxf).not.toContain('RAMKA_OBSZARU');
		// warstwica przycięta do szerokości pola rysunku
		expect(dxf).not.toMatch(/\n10\n-500\n/);
	});

	it('wybrana działka: linia przerywana i kropki w narożach w ramce', () => {
		// pięciokąt z jednym narożem poza polem rysunku (y = 100)
		const selected = [
			[
				[
					[40, 40],
					[60, 40],
					[60, 60],
					[50, 100],
					[40, 60]
				]
			]
		] as CollectedData['selectedParcel'];
		const { dxf } = toDxf({ ...data, selectedParcel: selected }, opts);
		// typ linii KRESKOWA: kreska 4 mm + przerwa 2 mm w skali 1:250 = 1,5 m wzoru
		expect(dxf).toMatch(/\n2\nKRESKOWA\n[\s\S]*?\n40\n1\.5\n/);
		// warstwa obrysu z typem linii KRESKOWA
		expect(dxf).toMatch(/\n2\nDZIALKA_WYBRANA\n[\s\S]*?\n6\nKRESKOWA\n/);
		// kropki tylko w czterech narożach leżących w ramce
		expect(dxf.match(/\n8\nDZIALKA_WYBRANA_NAROZA\n/g)).toHaveLength(4);
		expect(dxf).toMatch(/\n42\n1\n/); // łuk (bulge) kropki
	});

	it('bez wybranej działki – bez warstw działki wybranej', () => {
		const { dxf } = toDxf(data, opts);
		expect(dxf).not.toContain('DZIALKA_WYBRANA');
		expect(dxf).not.toContain('KRESKOWA');
	});

	it('plik otwiera się z widokiem wyśrodkowanym na arkuszu (mimo wypełnień HATCH)', () => {
		const { dxf } = toDxf(data, { ...opts, hatchBuildings: true });
		expect(dxf).toContain('HATCH');
		const vport = /\n2\n\*Active\n[\s\S]*?\n12\n([-\d.e]+)\n22\n([-\d.e]+)\n[\s\S]*?\n40\n([-\d.e]+)\n/.exec(dxf)!;
		const [cx, cy, h] = vport.slice(1).map(Number);
		const p = sheet.paper;
		expect(cx).toBeCloseTo((p[0] + p[2]) / 2, 6);
		expect(cy).toBeCloseTo((p[1] + p[3]) / 2, 6);
		// widok obejmuje arkusz, ale nie sięga punktu 0,0 w skali całego układu
		expect(h).toBeGreaterThanOrEqual(p[3] - p[1]);
		expect(h).toBeLessThan(200);
		expect(dxf).toMatch(/\n9\n\$EXTMIN\n10\n/);
	});

	it('bez strzałki i bez arkusza', () => {
		const { dxf } = toDxf({ ...data, sheet: null }, { ...opts, sheet: null, northArrow: false });
		expect(dxf).not.toContain('POLNOC');
		expect(dxf).toContain('RAMKA_OBSZARU');
	});
});
