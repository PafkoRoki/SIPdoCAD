import { describe, expect, it } from 'vitest';
import { clipBoundary, clipLine, clipPolygon, clipRing, type Rect } from './clip';
import {
	landcoverClass,
	natureName,
	gridMedian,
	sampleGrid,
	shortStreetName,
	terrainMesh,
	toClippedArea,
	toStreets
} from './derive';
import { parseWfs } from './gml';
import { toDxf } from './dxf';
import { DEFAULT_OPTIONS } from './request';
import type { CollectedData, ElevationGrid, Feature } from './types';

const R: Rect = [0, 0, 10, 10];
const f = (over: Partial<Feature>): Feature => ({ id: 'x', props: {}, polygons: [], lines: [], points: [], ...over });

describe('Przycinanie do ramki', () => {
	it('pierścień częściowo poza ramką', () => {
		const ring = clipRing([[-5, -5], [5, -5], [5, 5], [-5, 5]], R);
		const xs = ring.map((p) => p[0]);
		const ys = ring.map((p) => p[1]);
		expect(Math.min(...xs)).toBe(0);
		expect(Math.max(...xs)).toBe(5);
		expect(Math.min(...ys)).toBe(0);
	});
	it('poligon całkowicie poza ramką → null', () => {
		expect(clipPolygon([[[20, 20], [30, 20], [30, 30]]], R)).toBeNull();
	});
	it('linia przechodząca przez ramkę dwukrotnie rozpada się na dwa fragmenty', () => {
		const parts = clipLine([[-5, 2], [5, 2], [5, 20], [8, 20], [8, 5], [15, 5]], R);
		expect(parts).toHaveLength(2);
		expect(parts[0]).toEqual([[0, 2], [5, 2], [5, 10]]);
		expect(parts[1]).toEqual([[8, 10], [8, 5], [10, 5]]);
	});
	it('granica obiektu większego niż ramka nie rysuje krawędzi ramki', () => {
		expect(clipBoundary([[[-5, -5], [15, -5], [15, 15], [-5, 15]]], R)).toEqual([]);
	});
});

describe('Klasyfikacja i nazwy', () => {
	it('pokrycie terenu wg listy kodowej INSPIRE i identyfikatora BDOT10k', () => {
		expect(landcoverClass(f({ props: { HREFS: 'manyFamiliesHousing' } }))).toBe('ZABUDOWA');
		expect(landcoverClass(f({ props: { HREFS: 'roadAndRailwayTracks' } }))).toBe('KOMUNIKACJA');
		expect(landcoverClass(f({ props: { HREFS: 'flowingWater' } }))).toBe('WODY');
		expect(landcoverClass(f({ props: { HREFS: 'grass' } }))).toBe('ZIELEN');
		expect(landcoverClass(f({ props: { HREFS: 'square' } }))).toBe('PLACE');
		expect(landcoverClass(f({ id: 'OT_PTLZ_A.123' }))).toBe('LASY');
	});
	it('nazwy ulic i form ochrony przyrody', () => {
		expect(shortStreetName('ulica Marszałkowska')).toBe('ul. Marszałkowska');
		expect(shortStreetName('Aleje Jerozolimskie')).toBe('Aleje Jerozolimskie');
		expect(natureName('REZERWAT', { nazwa: 'Las Bielański' })).toBe('rez. Las Bielański');
		expect(natureName('NATURA2000', { nazwa: 'Dolina Środkowej Wisły', kod: 'PLB140004' })).toBe(
			'N2000 Dolina Środkowej Wisły PLB140004'
		);
		expect(natureName('POMNIK_PRZYRODY', { gatunek: 'Topola czarna - Populus nigra' })).toBe(
			'pomnik przyrody: Topola czarna'
		);
	});
	it('ulice łączone po nazwie i przycięte', () => {
		const s = toStreets(
			[
				f({ id: 'a', props: { NAZWA_ULICY: 'ulica Prosta' }, lines: [[[-5, 5], [15, 5]]] }),
				f({ id: 'b', props: { NAZWA_ULICY: 'ulica Prosta' }, lines: [[[5, -5], [5, 3]]] }),
				f({ id: 'c', props: { NAZWA_ULICY: 'ulica Daleka' }, lines: [[[50, 50], [60, 60]]] })
			],
			R
		);
		expect(s).toHaveLength(1);
		expect(s[0].name).toBe('ul. Prosta');
		expect(s[0].parts).toHaveLength(2);
	});
});

describe('Teren 3D', () => {
	const g: ElevationGrid = {
		ncols: 3,
		nrows: 2,
		xll: 100,
		yll: 200,
		cellsize: 1,
		nodata: -9999,
		values: Float32Array.from([1, 2, 3, 4, 5, -9999])
	};
	it('próbkowanie siatki (wiersze od północy)', () => {
		expect(sampleGrid(g, 100.5, 201.5)).toBe(1); // górny lewy
		expect(sampleGrid(g, 100.5, 200.5)).toBe(4); // dolny lewy
		expect(sampleGrid(g, 102.5, 200.5)).toBeNaN(); // brak danych
		expect(sampleGrid(g, 50, 50)).toBeNaN(); // poza siatką
		expect(sampleGrid(g, 50, 500, true)).toBe(1); // przyciągnięty do narożnika
		expect(gridMedian(g)).toBe(3);
	});
	it('siatka 3D z przeliczeniem współrzędnych', () => {
		const m = terrainMesh(g, ([x, y]) => [x + 1000, y + 2000]);
		expect([m.rows, m.cols]).toEqual([2, 3]);
		expect([m.xyz[0], m.xyz[1], m.xyz[2]]).toEqual([1100.5, 2201.5, 1]);
		expect(m.xyz[5 * 3 + 2]).toBeNaN();
	});
});

describe('DXF – nowe warstwy', () => {
	const base: CollectedData = {
		epsg: 2178,
		crsName: 'PL-2000 strefa 7 (EPSG:2178)',
		extent: [0, 0, 100, 100],
		parcels: [],
		buildings: parseWfs(`<wfs:member><ms:budynki gml:id="b1"><ms:geom><gml:Polygon gml:id="p"><gml:exterior><gml:LinearRing><gml:posList>10 10 10 20 20 20 20 10 10 10</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon></ms:geom><ms:KONDYGNACJE_NADZIEMNE>2</ms:KONDYGNACJE_NADZIEMNE></ms:budynki></wfs:member>`).features,
		addresses: [],
		contours: [],
		contourInterval: 0,
		streets: [{ name: 'ul. Prosta', parts: [[[0, 50], [100, 50]]] }],
		districts: [toClippedArea(f({ polygons: [[[[-10, -10], [60, -10], [60, 110], [-10, 110]]]] }), 'OBREB', 'obr. 5-05-01', [0, 0, 100, 100])!],
		landcover: [toClippedArea(f({ polygons: [[[[0, 0], [30, 0], [30, 30], [0, 30]]]] }), 'WODY', '', [0, 0, 100, 100])!],
		nature: [toClippedArea(f({ polygons: [[[[50, 50], [90, 50], [90, 90], [50, 90]]]] }), 'REZERWAT', 'rez. Test', [0, 0, 100, 100])!],
		monuments: [{ kind: 'POMNIK_PRZYRODY', name: 'pomnik przyrody: Dąb', point: [40, 40] }],
		terrain: { rows: 2, cols: 2, xyz: Float64Array.from([0, 100, 110, 100, 100, 111, 0, 0, 112, 100, 0, 113]) },
		buildingBase: [110],
		sheet: null,
		selectedParcel: [],
		northRotation: 0,
		warnings: [],
		fetchedAt: '2026-12-08T00:00:00.000Z'
	};

	it('zapisuje ulice, granice, pokrycie, przyrodę i teren 3D', () => {
		const { dxf, stats } = toDxf(base, { ...DEFAULT_OPTIONS, bounds: { west: 0, south: 0, east: 0, north: 0 }, buildings3d: true });
		for (const l of ['PRG_ULICE', 'PRG_ULICE_NAZWY', 'PRG_OBREBY', 'PRG_OBREBY_NAZWY', 'BDOT_WODY', 'BDOT_WODY_WYPELNIENIE', 'GDOS_REZERWAT', 'GDOS_POMNIKI_PRZYRODY', 'NMT_TEREN_3D'])
			expect(dxf).toContain(l);
		for (const t of ['ul. Prosta', 'obr. 5-05-01', 'rez. Test', 'pomnik przyrody: Dąb']) expect(dxf).toContain(t);
		expect(stats.terrain).toBe(1);
		// bryła budynku stoi na terenie: 110 + 2 × 3 m = 116
		expect(dxf).toMatch(/\n30\n116\n/);
		// warstw bez obiektów nie ma w pliku
		expect(dxf).not.toContain('EGIB_DZIALKI');
	});

	it('wszystkie opisy w stylu z czcionką ISOCPEUR', () => {
		const opts = { ...DEFAULT_OPTIONS, bounds: { west: 0, south: 0, east: 0, north: 0 } };
		const fl = toDxf(base, opts).dxf;
		expect(fl).toContain('isocpeur.ttf');
		// każdy TEXT wskazuje styl SIP_OPISY (kod 7)
		const texts = (fl.match(/\nTEXT\n/g) ?? []).length;
		expect(texts).toBeGreaterThan(0);
		expect((fl.match(/\n7\nSIP_OPISY\n/g) ?? []).length).toBe(texts);
	});
});
