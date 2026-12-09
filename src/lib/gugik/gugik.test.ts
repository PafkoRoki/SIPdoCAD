import { describe, expect, it } from 'vitest';
import { parseWfs, parseCoords } from './gml';
import { resolveCrs, bufferBounds, boundsSizeMeters } from './crs';
import { autoInterval, contourGrid, parseAsciiGrid, simplify } from './contours';
import { toDxf, labelPoint, buildingLabel, addressLabel } from './dxf';
import { fromQuery, toQuery, DEFAULT_OPTIONS } from './request';
import { looksLikeParcel, polygonCentroid, wktToGeoJson } from './search';
import type { CollectedData, ExportOptions } from './types';
import type * as GJ from 'geojson';

const EGIB = `<wfs:FeatureCollection xmlns:ms="m" xmlns:gml="g" xmlns:wfs="w" numberReturned="1" next="x">
<wfs:member><ms:budynki gml:id="budynki.1"><ms:geom><gml:Polygon gml:id="p1">
<gml:exterior><gml:LinearRing><gml:posList srsDimension="2">5788000 7500000 5788000 7500010 5788010 7500010 5788010 7500000 5788000 7500000</gml:posList></gml:LinearRing></gml:exterior>
<gml:interior><gml:LinearRing><gml:posList srsDimension="2">5788004 7500004 5788004 7500006 5788006 7500006 5788004 7500004</gml:posList></gml:LinearRing></gml:interior>
</gml:Polygon></ms:geom><ms:ID_BUDYNKU>146510_8.0502.34_BUD</ms:ID_BUDYNKU><ms:KONDYGNACJE_NADZIEMNE>5</ms:KONDYGNACJE_NADZIEMNE><ms:RODZAJ>m</ms:RODZAJ></ms:budynki></wfs:member>
</wfs:FeatureCollection>`;

const PRG = `<wfs:FeatureCollection xmlns:wfs="w" xmlns:gml="g" xmlns:adresyUlice="a" numberMatched="9" numberReturned="1">
<wfs:member><adresyUlice:A07_Punkty_adresowe gml:id="A07.1"><adresyUlice:NAZWA_ULICY>ulica Marszałkowska</adresyUlice:NAZWA_ULICY>
<adresyUlice:NUMER_PORZADKOWY>99A</adresyUlice:NUMER_PORZADKOWY><adresyUlice:GEOMETRIA><gml:Point gml:id="pt" srsName="urn:ogc:def:crs:EPSG::2178"><gml:pos>5788382.8 7500757.3</gml:pos></gml:Point></adresyUlice:GEOMETRIA>
</adresyUlice:A07_Punkty_adresowe></wfs:member></wfs:FeatureCollection>`;

describe('GML', () => {
	it('zamienia osie N,E → E,N i usuwa punkt zamykający', () => {
		expect(parseCoords('1 2 3 4 5 6 1 2')).toEqual([[2, 1], [4, 3], [6, 5]]);
	});
	it('parsuje poligon z otworem i atrybuty EGiB', () => {
		const p = parseWfs(EGIB);
		expect(p.hasNext).toBe(true);
		expect(p.features[0].id).toBe('146510_8.0502.34_BUD');
		expect(p.features[0].polygons[0]).toHaveLength(2);
		expect(p.features[0].polygons[0][0][0]).toEqual([7500000, 5788000]);
		expect(buildingLabel(p.features[0].props)).toBe('m5');
	});
	it('parsuje punkty adresowe PRG', () => {
		const p = parseWfs(PRG);
		expect(p.features).toHaveLength(1);
		expect(p.features[0].points[0]).toEqual([7500757.3, 5788382.8]);
		expect(addressLabel(p.features[0].props)).toBe('99A');
		expect(p.features[0].props.NAZWA_ULICY).toBe('ulica Marszałkowska');
	});
	it('parsuje osie ulic (LineString z atrybutami w elemencie)', () => {
		const xml = `<wfs:member><adresyUlice:A08_Ulice gml:id="u1"><adresyUlice:NAZWA_ULICY>ulica Lindego</adresyUlice:NAZWA_ULICY><adresyUlice:GEOMETRIA><gml:LineString srsName="urn:ogc:def:crs:EPSG::2178" srsDimension="2" gml:id="u1.g"><gml:posList>10 20 30 40 50 60</gml:posList></gml:LineString></adresyUlice:GEOMETRIA></adresyUlice:A08_Ulice></wfs:member>`;
		const p = parseWfs(xml);
		expect(p.features).toHaveLength(1);
		expect(p.features[0].lines).toEqual([[[20, 10], [40, 30], [60, 50]]]);
	});
	it('zgłasza wyjątek usługi', () => {
		expect(parseWfs('<ows:ExceptionText>Zły &amp; zakres</ows:ExceptionText>').exception).toBe('Zły & zakres');
	});
});

describe('Układy', () => {
	it('dobiera strefę PL-2000', () => {
		expect(resolveCrs('pl2000', 14.6).epsg).toBe(2176);
		expect(resolveCrs('pl2000', 17).epsg).toBe(2177);
		expect(resolveCrs('pl2000', 21).epsg).toBe(2178);
		expect(resolveCrs('pl2000', 23.2).epsg).toBe(2179);
		expect(resolveCrs('pl1992', 21).epsg).toBe(2180);
		expect(resolveCrs('pl2000', 21).proj4).toContain('+x_0=7500000');
	});
	it('bufor w metrach', () => {
		const b = bufferBounds({ west: 21, east: 21, south: 52, north: 52 }, 100);
		const s = boundsSizeMeters(b);
		expect(s.width).toBeCloseTo(200, 0);
		expect(s.height).toBeCloseTo(200, 0);
	});
});

describe('NMT i warstwice', () => {
	// Stożek: wysokość maleje od środka; nagłówek w kopercie multipart jak w usłudze WCS
	const n = 21;
	const vals: string[] = [];
	for (let r = 0; r < n; r++) {
		const row: number[] = [];
		for (let c = 0; c < n; c++) row.push(100 - Math.hypot(r - 10, c - 10));
		vals.push(row.join(' '));
	}
	const asc = `--wcs\r\nContent-Type: image/x-aaigrid\r\n\r\nncols ${n}\nnrows ${n}\nxllcorner 1000\nyllcorner 2000\ncellsize 1\nNODATA_value -9999\n${vals.join('\n')}\n--wcs--`;

	it('parsuje ASCII Grid z koperty multipart', () => {
		const g = parseAsciiGrid(asc);
		expect(g.ncols).toBe(n);
		expect(g.xll).toBe(1000);
		expect(g.values[10 * n + 10]).toBe(100);
		expect(g.nodata).toBe(-9999);
	});

	it('warstwice stożka są zamkniętymi okręgami', () => {
		const lines = contourGrid(parseAsciiGrid(asc), 2);
		const at96 = lines.filter((l) => l.level === 96);
		expect(at96).toHaveLength(1);
		const ring = at96[0].points;
		expect(ring[0]).toEqual(ring[ring.length - 1]);
		// promień ok. 4 m od środka komórki (1010.5, 2010.5)
		for (const [x, y] of ring) expect(Math.hypot(x - 1010.5, y - 2010.5)).toBeCloseTo(4, 0);
	});

	it('automatyczne cięcie i upraszczanie', () => {
		expect(autoInterval(100, 110)).toBe(0.5);
		expect(autoInterval(100, 150)).toBe(2);
		expect(autoInterval(0, 1000)).toBe(50);
		expect(simplify([[0, 0], [1, 0.001], [2, 0], [3, 0]], 0.1)).toEqual([[0, 0], [3, 0]]);
	});
});

describe('Zapytanie eksportu', () => {
	const bounds = { west: 21.01, south: 52.229, east: 21.014, north: 52.231 };
	it('przechodzi w obie strony', () => {
		const o = fromQuery(toQuery({ ...DEFAULT_OPTIONS, bounds, layers: ['dzialki', 'adresy'], crs: 'pl1992' }));
		expect(typeof o).toBe('object');
		expect((o as ExportOptions).layers).toEqual(['dzialki', 'adresy']);
		expect((o as ExportOptions).crs).toBe('pl1992');
	});
	it('odrzuca obszar poza Polską i za duży', () => {
		expect(fromQuery(toQuery({ ...DEFAULT_OPTIONS, bounds: { west: 13, south: 52, east: 13.01, north: 52.01 } }))).toMatch(/poza Polską/);
		expect(fromQuery(toQuery({ ...DEFAULT_OPTIONS, bounds: { west: 21, south: 52, east: 21.1, north: 52.1 } }))).toMatch(/za duży/);
	});
});

describe('Wyszukiwarka', () => {
	it('rozpoznaje działkę', () => {
		expect(looksLikeParcel('146510_8.0502.13/8')).toBe(true);
		expect(looksLikeParcel('Zalesie 12/3')).toBe(true);
		expect(looksLikeParcel('Warszawa, Marszałkowska 1')).toBe(false);
		expect(looksLikeParcel('Zakopane')).toBe(false);
	});
	it('WKT → GeoJSON', () => {
		const { geometry, bounds } = wktToGeoJson('SRID=4326;POLYGON((21 52,21.1 52,21.1 52.1,21 52))');
		expect(geometry.type).toBe('Polygon');
		expect(bounds).toEqual({ west: 21, east: 21.1, south: 52, north: 52.1 });
		const mp = wktToGeoJson('MULTIPOLYGON(((1 1,2 1,2 2,1 1)),((5 5,6 5,6 6,5 5)))');
		expect(mp.geometry.type).toBe('MultiPolygon');
		expect((mp.geometry as GJ.MultiPolygon).coordinates).toHaveLength(2);
	});
});

describe('DXF', () => {
	const data: CollectedData = {
		epsg: 2178,
		crsName: 'PL-2000 strefa 7 (EPSG:2178)',
		extent: [7499990, 5787990, 7500050, 5788050],
		parcels: [],
		buildings: parseWfs(EGIB).features,
		addresses: parseWfs(PRG).features,
		contours: [
			{ level: 110, points: [[7500000, 5788000], [7500010, 5788005], [7500020, 5788000], [7500030, 5788004], [7500040, 5788000], [7500050, 5788001]] },
			{ level: 111, points: [[7500000, 5788010], [7500050, 5788010]] }
		],
		contourInterval: 1,
		streets: [],
		districts: [],
		landcover: [],
		nature: [],
		monuments: [],
		terrain: null,
		buildingBase: null,
		sheet: null,
		selectedParcel: [],
		northRotation: 0,
		warnings: [],
		fetchedAt: '2026-12-08T00:00:00.000Z'
	};
	const opts: ExportOptions = { ...DEFAULT_OPTIONS, bounds: { west: 0, south: 0, east: 0, north: 0 } };

	it('punkt opisu w kształcie L leży wewnątrz', () => {
		const [x, y] = labelPoint([[[0, 0], [10, 0], [10, 1], [1, 1], [1, 10], [0, 10]]]);
		expect((x <= 10 && y <= 1) || (x <= 1 && y <= 10)).toBe(true);
	});

	it('warstwy, rzędne warstwic, opisy', () => {
		const { dxf, stats } = toDxf(data, opts);
		expect(stats).toMatchObject({ parcels: 0, buildings: 1, addresses: 1, contours: 2, streets: 0, terrain: 0 });
		for (const l of ['EGIB_BUDYNKI', 'PRG_ADRESY', 'NMT_WARSTWICE', 'NMT_WARSTWICE_ZASADNICZE', 'RAMKA_OBSZARU'])
			expect(dxf).toContain(l);
		expect(dxf).not.toContain('EGIB_DZIALKI');
		expect(dxf).toContain('99A');
		expect(dxf).toContain('m5');
		// rzędna 110 jako elevation (kod 38) i opis warstwicy zasadniczej (110 = 5 × 1 × 22)
		expect(dxf).toMatch(/\n38\n110\n/);
		expect(dxf).toContain('7500000');
	});

	it('współrzędne lokalne i bryły 3D', () => {
		const { dxf, basePoint } = toDxf(data, { ...opts, origin: 'local', buildings3d: true });
		expect(basePoint).toEqual([7499900, 5787900]);
		expect(dxf).toContain('3DFACE');
		expect(dxf).toMatch(/\n30\n15\n/); // 5 kondygnacji × 3 m
	});
});

describe('Środek geometryczny działki', () => {
	it('liczy centroid wielokąta niezależnie od kierunku obrysu', () => {
		// litera L: kwadrat 2×2 bez prawej górnej ćwiartki – centroid różny od środka prostokąta
		const ring = [
			[0, 0],
			[2, 0],
			[2, 1],
			[1, 1],
			[1, 2],
			[0, 2],
			[0, 0]
		];
		const [x, y] = polygonCentroid({ type: 'Polygon', coordinates: [ring] })!;
		expect(x).toBeCloseTo(5 / 6, 9);
		expect(y).toBeCloseTo(5 / 6, 9);
		const [xr, yr] = polygonCentroid({ type: 'Polygon', coordinates: [[...ring].reverse()] })!;
		expect(xr).toBeCloseTo(5 / 6, 9);
		expect(yr).toBeCloseTo(5 / 6, 9);
	});

	it('odejmuje otwory i waży części wielokąta polem', () => {
		const sq = (x0: number, y0: number, s: number) => [
			[x0, y0],
			[x0 + s, y0],
			[x0 + s, y0 + s],
			[x0, y0 + s],
			[x0, y0]
		];
		// kwadrat 4×4 z otworem 2×2 przy prawej krawędzi → środek przesunięty w lewo
		const [hx, hy] = polygonCentroid({ type: 'Polygon', coordinates: [sq(0, 0, 4), sq(2, 1, 2)] })!;
		expect(hx).toBeCloseTo((16 * 2 - 4 * 3) / 12, 9);
		expect(hy).toBeCloseTo(2, 9);
		// dwie części: 1×1 i 3×3 → bliżej większej
		const [mx] = polygonCentroid({ type: 'MultiPolygon', coordinates: [[sq(0, 0, 1)], [sq(10, 0, 3)]] })!;
		expect(mx).toBeCloseTo((1 * 0.5 + 9 * 11.5) / 10, 9);
	});
});
