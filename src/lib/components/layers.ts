// Podkłady i warstwy podglądu dla mapy Leaflet.
// Mapa działa w dwóch układach:
//  - 'web'    – EPSG:3857 (kafle OpenStreetMap)
//  - 'pl1992' – EPSG:2180, natywne kafle WMTS GUGiK (szybsze niż WMS, bo gotowe na serwerze)

import type { ExportLayer } from '$lib/gugik/types';

export type MapCrs = 'web' | 'pl1992';

/**
 * Siatka kafli WMTS GUGiK „EPSG:2180” (wspólna dla ortofotomapy i map 13-poziomowych, które
 * zaczynają się od poziomu 2 ortofotomapy). Poziomy NIE są potęgami dwójki
 * (np. 66,1 → 26,5 m/px), dlatego rozdzielczości pochodzą wprost z GetCapabilities.
 */
const SCALE_DENOMINATORS = [
	30238155.714285716, 15119077.857142858, 7559538.928571429, 3779769.4642857146, 1889884.7321428573,
	944942.3660714286, 472471.1830357143, 236235.59151785716, 94494.23660714286, 47247.11830357143,
	23623.559151785714, 9449.423660714287, 4724.711830357143, 1889.8847321428573, 944.9423660714286,
	472.4711830357143, 236.23559151785716
];

export const PL1992_GRID = {
	/** lewy górny narożnik [E, N] */
	origin: [100000, 850000] as [number, number],
	/** rozdzielczości poziomów 0–16 (m/px) = mianownik skali × 0,28 mm */
	resolutions: SCALE_DENOMINATORS.map((s) => s * 0.00028)
};

const R = PL1992_GRID.resolutions;
const last = R.length - 1;

/** Rozdzielczość (m/px) dla zoomu mapy PL-1992 – także ułamkowego (interpolacja logarytmiczna) */
export function pl1992Resolution(z: number): number {
	if (z <= 0) return R[0] * 2 ** -z;
	if (z >= last) return R[last] / 2 ** (z - last);
	const i = Math.floor(z);
	return R[i] * (R[i + 1] / R[i]) ** (z - i);
}

/** Zoom mapy PL-1992 dla rozdzielczości (m/px) – odwrotność pl1992Resolution */
export function pl1992Zoom(res: number): number {
	if (res >= R[0]) return -Math.log2(res / R[0]);
	if (res <= R[last]) return last + Math.log2(R[last] / res);
	let i = 0;
	while (R[i + 1] > res) i++;
	return i + Math.log(res / R[i]) / Math.log(R[i + 1] / R[i]);
}

export interface Basemap {
	id: string;
	label: string;
	/** układ mapy wymagany przez podkład */
	crs: MapCrs;
	url?: string;
	/** kafle 512 px (GUGiK) albo 256 px (OSM) */
	tileSize?: number;
	/** zakres natywnych poziomów w jednostkach zoomu mapy */
	minNativeZoom?: number;
	maxNativeZoom?: number;
	/** przesunięcie numeru poziomu w adresie kafla (siatki 13-poziomowe zaczynają się od poziomu 2) */
	zoomOffset?: number;
	attribution?: string;
	/** klasa CSS warstwy (np. filtr wyciszający) */
	className?: string;
}

const WMTS = (service: string, layer: string, format: string) =>
	`https://mapy.geoportal.gov.pl/wss/service/${service}?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0` +
	`&LAYER=${encodeURIComponent(layer)}&STYLE=default&FORMAT=${encodeURIComponent(format)}` +
	`&TILEMATRIXSET=EPSG:2180&TILEMATRIX=EPSG:2180:{z}&TILEROW={y}&TILECOL={x}`;

export const BASEMAPS: Basemap[] = [
	{
		id: 'jasny',
		label: 'Jasny',
		crs: 'web',
		// Kafle OSM wyciszone filtrem CSS (szarość, niski kontrast) – działki z ewidencji dobrze się odcinają.
		// (Kafle CARTO Positron wymagają obecnie klucza API.)
		url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
		tileSize: 256,
		maxNativeZoom: 19,
		className: 'podklad-jasny',
		attribution:
			'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">współtwórcy OpenStreetMap</a>'
	},
	{
		id: 'osm',
		label: 'OpenStreetMap',
		crs: 'web',
		url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
		tileSize: 256,
		maxNativeZoom: 19,
		attribution:
			'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">współtwórcy OpenStreetMap</a>'
	},
	{
		id: 'orto',
		label: 'Ortofotomapa',
		crs: 'pl1992',
		url: WMTS('PZGIK/ORTO/WMTS/StandardResolution', 'ORTOFOTOMAPA', 'image/jpeg'),
		maxNativeZoom: 16,
		attribution: 'Ortofotomapa © GUGiK'
	},
	{
		id: 'bdot',
		label: 'Mapa BDOT10k',
		crs: 'pl1992',
		url: WMTS('WMTS/guest/wmts/BDOT10k-BDOO', 'BDOT10k', 'image/png'),
		minNativeZoom: 2,
		maxNativeZoom: 14,
		zoomOffset: -2,
		attribution: 'BDOT10k © GUGiK'
	},
	{
		id: 'topo',
		label: 'Mapa topograficzna',
		crs: 'pl1992',
		url: WMTS('WMTS/guest/wmts/TOPO', 'MAPA TOPOGRAFICZNA', 'image/jpeg'),
		minNativeZoom: 2,
		maxNativeZoom: 14,
		zoomOffset: -2,
		attribution: 'Mapa topograficzna © GUGiK'
	},
	{
		id: 'rzezba',
		label: 'Rzeźba terenu',
		crs: 'pl1992',
		url: WMTS('PZGIK/NMT/GRID1/WMTS/ShadedRelief', 'ISOK_Cien', 'image/jpeg'),
		minNativeZoom: 2,
		maxNativeZoom: 14,
		zoomOffset: -2,
		attribution: 'Cieniowanie NMT © GUGiK'
	}
];

export interface Overlay {
	id: string;
	label: string;
	url: string;
	layers: string;
	/** widoczna od tej rozdzielczości mapy (m/px) w dół */
	maxResolution: number;
	attribution: string;
	hint: string;
	/** warstwy eksportu, które ta nakładka pokazuje; brak – nakładka tylko do podglądu (włączana ręcznie) */
	forLayers?: ExportLayer[];
	/** krycie 0–1 (domyślnie 1) */
	opacity?: number;
}

const INTEGRACJA = 'https://integracja.gugik.gov.pl/cgi-bin';
const GEOPORTAL = 'https://mapy.geoportal.gov.pl/wss';
const KIN = `${GEOPORTAL}/ext/KrajowaIntegracjaNumeracjiAdresowej`;

/** Kolejność na liście = kolejność rysowania (od spodu) */
export const OVERLAYS: Overlay[] = [
	{
		id: 'teren',
		label: 'Rzeźba terenu (NMT)',
		url: `${GEOPORTAL}/service/PZGIK/NMT/GRID1/WMS/ShadedRelief`,
		layers: 'Raster',
		maxResolution: 40,
		opacity: 0.45,
		attribution: 'NMT © GUGiK',
		hint: 'przybliż mapę',
		forLayers: ['warstwice', 'teren3d']
	},
	{
		id: 'pokrycie',
		label: 'Pokrycie terenu (BDOT10k)',
		url: `${GEOPORTAL}/service/pub/guest/kompozycja_BDOT10k_WMS/MapServer/WMSServer`,
		layers: 'WPow,TLes,RKr,RTr,RZab,UTrw,TPrz,TerCm,Pl1,Pl2,Pl3,GNu1,GNu2,TPi1,TPi2,TKa1,TKa2',
		maxResolution: 12,
		opacity: 0.9,
		attribution: 'BDOT10k © GUGiK',
		hint: 'przybliż do skali dzielnicy',
		forLayers: ['pokrycie']
	},
	{
		id: 'mpzp',
		label: 'Plany miejscowe (MPZP)',
		url: `${GEOPORTAL}/ext/KrajowaIntegracjaMiejscowychPlanowZagospodarowaniaPrzestrzennego`,
		layers: 'raster,wektor-str,wektor-lzb,wektor-pow,wektor-lin,wektor-pkt,granice',
		maxResolution: 12,
		opacity: 0.75,
		attribution: 'MPZP © GUGiK (KIMPZP)',
		hint: 'przybliż do skali dzielnicy'
	},
	{
		id: 'przyroda',
		label: 'Ochrona przyrody (GDOŚ)',
		url: 'https://sdi.gdos.gov.pl/wms',
		layers:
			'GDOS:ParkiNarodowe,GDOS:ParkiKrajobrazowe,GDOS:ObszaryChronionegoKrajobrazu,GDOS:ObszarySpecjalnejOchrony,GDOS:SpecjalneObszaryOchrony,GDOS:Rezerwaty,GDOS:UzytkiEkologiczne,GDOS:ZespolyPrzyrodniczoKrajobrazowe,GDOS:StanowiskaDokumentacyjne,GDOS:PomnikiPrzyrody',
		maxResolution: 60,
		opacity: 0.7,
		attribution: 'Formy ochrony przyrody © GDOŚ',
		hint: 'przybliż mapę',
		forLayers: ['przyroda']
	},
	{
		id: 'obreby',
		label: 'Obręby i gminy (PRG)',
		url: `${GEOPORTAL}/service/PZGIK/PRG/WMS/AdministrativeBoundaries`,
		layers: 'A03_Granice_gmin,A06_Granice_obrebow_ewidencyjnych',
		maxResolution: 30,
		attribution: 'PRG © GUGiK',
		hint: 'przybliż mapę',
		forLayers: ['obreby']
	},
	{
		id: 'dzialki',
		label: 'Działki (EGiB)',
		url: `${INTEGRACJA}/KrajowaIntegracjaEwidencjiGruntow`,
		layers: 'dzialki,numery_dzialek',
		maxResolution: 3.5,
		attribution: 'EGiB © GUGiK (KIEG)',
		hint: 'przybliż do skali osiedla',
		forLayers: ['dzialki']
	},
	{
		id: 'budynki',
		label: 'Budynki (EGiB)',
		url: `${INTEGRACJA}/KrajowaIntegracjaEwidencjiGruntow`,
		layers: 'budynki',
		// usługa pokazuje budynki od skali 1:2500 (≈ 0,7 m/px)
		maxResolution: 0.7,
		attribution: 'EGiB © GUGiK (KIEG)',
		hint: 'przybliż do skali ulicy',
		forLayers: ['budynki']
	},
	{
		id: 'uzbrojenie',
		label: 'Uzbrojenie terenu',
		url: `${INTEGRACJA}/KrajowaIntegracjaUzbrojeniaTerenu`,
		layers:
			'przewod_wodociagowy,przewod_kanalizacyjny,przewod_cieplowniczy,przewod_gazowy,przewod_elektroenergetyczny,przewod_telekomunikacyjny,przewod_specjalny,przewod_niezidentyfikowany,przewod_urzadzenia',
		maxResolution: 1.6,
		attribution: 'GESUT © GUGiK (KIUT)',
		hint: 'przybliż do skali ulicy'
	},
	{
		id: 'ulice',
		label: 'Ulice (PRG)',
		url: KIN,
		layers: 'A08_Ulice_Linie',
		maxResolution: 6,
		attribution: 'PRG © GUGiK',
		hint: 'przybliż do skali dzielnicy',
		forLayers: ['ulice']
	},
	{
		id: 'adresy',
		label: 'Punkty adresowe (PRG)',
		url: KIN,
		layers: 'A07_Punkty_adresowe',
		maxResolution: 1.5,
		attribution: 'PRG © GUGiK',
		hint: 'przybliż do skali ulicy',
		forLayers: ['adresy']
	}
];

/** Nakładki pokazujące wybrane warstwy eksportu */
export function overlaysFor(layers: ExportLayer[]): string[] {
	return OVERLAYS.filter((o) => o.forLayers?.some((l) => layers.includes(l))).map((o) => o.id);
}

/** Nakładki tylko do podglądu (nie do eksportu) */
export const PREVIEW_ONLY = OVERLAYS.filter((o) => !o.forLayers);
