// Wspólne typy aplikacji SIP do CAD

import type * as GJ from 'geojson';
import type { SheetLayout, SheetOptions } from './sheet';

/** Prostokąt w WGS84 (stopnie) */
export interface Bounds {
	west: number;
	south: number;
	east: number;
	north: number;
}

/** Punkt [E, N] w metrach – X = wschód, Y = północ (konwencja CAD) */
export type XY = [number, number];
export type Ring = XY[];
/** Poligon: [obrys, ...otwory] */
export type Polygon = Ring[];

export type CrsMode = 'pl2000' | 'pl1992';

/** Obiekt z usługi WFS: atrybuty + geometria */
export interface Feature {
	id: string;
	props: Record<string, string>;
	polygons: Polygon[];
	/** linie otwarte (np. osie ulic) */
	lines: Ring[];
	points: XY[];
}

/** Warstwy, które można wyeksportować */
export type ExportLayer =
	| 'dzialki'
	| 'budynki'
	| 'adresy'
	| 'ulice'
	| 'obreby'
	| 'pokrycie'
	| 'przyroda'
	| 'warstwice'
	| 'teren3d';
export const EXPORT_LAYERS: ExportLayer[] = [
	'dzialki',
	'budynki',
	'adresy',
	'ulice',
	'obreby',
	'pokrycie',
	'przyroda',
	'warstwice',
	'teren3d'
];

export interface ExportOptions {
	bounds: Bounds;
	layers: ExportLayer[];
	crs: CrsMode;
	/** 'global' – pełne współrzędne; 'local' – od punktu bazowego (Revit, SketchUp) */
	origin: 'global' | 'local';
	/** Skala docelowa – wysokość tekstów (2 mm na wydruku) i rozmiar arkusza */
	scale: Scale;
	hatchBuildings: boolean;
	buildings3d: boolean;
	floorHeight: number;
	/** Cięcie warstwic w metrach; 0 = automatycznie */
	contourInterval: number;
	/** Arkusz wydruku (ramka, pas opisu, przycięcie do pola rysunku); null – bez arkusza */
	sheet: SheetOptions | null;
	/** Strzałka północy (blok POLNOC) */
	northArrow: boolean;
	/** Obrys wybranej działki w WGS84 – wyróżniony w DXF (linia przerywana, naroża kropkami) */
	selectedParcel?: GJ.Polygon | GJ.MultiPolygon | null;
}

export type Scale = 250 | 500 | 1000 | 2000;
export const SCALES: Scale[] = [250, 500, 1000, 2000];

/** Linia warstwicy z wysokością */
export interface ContourLine {
	level: number;
	points: XY[];
}

/** Siatka wysokości (NMT) – wiersze od północy */
export interface ElevationGrid {
	ncols: number;
	nrows: number;
	/** lewy dolny narożnik siatki (krawędź komórki) */
	xll: number;
	yll: number;
	cellsize: number;
	nodata: number | null;
	values: Float32Array;
}

/** Obszar przycięty do ramki eksportu (obręb, pokrycie terenu, forma ochrony przyrody) */
export interface ClippedArea {
	/** rodzaj, np. 'obreb', 'ZABUDOWA', 'REZERWAT' */
	kind: string;
	name: string;
	/** wnętrze przycięte do ramki (do wypełnień) */
	polygons: Polygon[];
	/** rzeczywista granica obiektu przycięta do ramki (bez krawędzi ramki) */
	boundary: Ring[];
	/** punkt opisu w ramce */
	label: XY | null;
}

export interface StreetLine {
	name: string;
	parts: Ring[];
}

export interface NamedPoint {
	kind: string;
	name: string;
	point: XY;
}

/** Siatka terenu 3D: punkty w węzłach (x, y, z), wiersz po wierszu; NaN = brak danych */
export interface TerrainMesh {
	rows: number;
	cols: number;
	xyz: Float64Array;
}

/** Dane zebrane z usług GUGiK, gotowe do zapisu w CAD (współrzędne w układzie docelowym) */
export interface CollectedData {
	epsg: number;
	crsName: string;
	/** ramka wybranego obszaru [minE, minN, maxE, maxN] */
	extent: [number, number, number, number];
	parcels: Feature[];
	buildings: Feature[];
	addresses: Feature[];
	contours: ContourLine[];
	contourInterval: number;
	streets: StreetLine[];
	/** granice obrębów ewidencyjnych i gmin */
	districts: ClippedArea[];
	/** pokrycie terenu BDOT10k */
	landcover: ClippedArea[];
	/** formy ochrony przyrody (GDOŚ) */
	nature: ClippedArea[];
	/** pomniki przyrody punktowe (GDOŚ) */
	monuments: NamedPoint[];
	terrain: TerrainMesh | null;
	/** rzędna terenu pod budynkami (gdy pobrano NMT) – ta sama kolejność co buildings */
	buildingBase: number[] | null;
	/** układ arkusza w układzie docelowym (gdy wybrano arkusz) */
	sheet: SheetLayout | null;
	/** wybrana działka w układzie docelowym (pusta lista – brak) */
	selectedParcel: Polygon[];
	/** kąt (°, przeciwnie do ruchu wskazówek) między północą siatki a geograficzną w środku obszaru */
	northRotation: number;
	warnings: string[];
	fetchedAt: string;
}

/** Wynik wyszukiwania */
export interface SearchResult {
	kind: 'adres' | 'miejscowosc' | 'dzialka';
	label: string;
	detail: string;
	lon: number;
	lat: number;
	/** zasięg obiektu (dla działki) */
	bounds?: Bounds;
	/** obrys działki w WGS84 (GeoJSON) */
	geometry?: GJ.Polygon | GJ.MultiPolygon;
}
