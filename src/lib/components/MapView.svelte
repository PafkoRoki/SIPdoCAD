<script lang="ts">
	// Mapa Leaflet: podkład OSM (EPSG:3857) albo natywne kafle WMTS GUGiK (PL-1992),
	// nakładki WMS GUGiK i zaznaczenie obszaru eksportu.
	import 'leaflet/dist/leaflet.css';
	import { onMount, untrack } from 'svelte';
	import proj4 from 'proj4';
	import type * as Leaflet from 'leaflet';
	import type * as GJ from 'geojson';
	import { BASEMAPS, OVERLAYS, PL1992_GRID, pl1992Resolution, pl1992Zoom, type MapCrs } from './layers';
	import { PL1992 } from '$lib/gugik/crs';
	import type { Bounds } from '$lib/gugik/types';

	interface Props {
		basemap: string;
		overlays: string[];
		/** obszar eksportu (prostokąt) */
		area: Bounds | null;
		/** obrys wybranej działki */
		parcel: GJ.Polygon | GJ.MultiPolygon | null;
		/** żądanie przelotu: punkt z przybliżeniem (m/px) albo prostokąt */
		flyTo: { center?: [number, number]; resolution?: number; bounds?: Bounds } | null;
		onview: (b: Bounds, resolution: number) => void;
		/** środek arkusza [lon, lat] – rysowany jako krzyż */
		cross?: [number, number] | null;
		/** kliknięcie w mapę [lon, lat] */
		onpick?: (lon: number, lat: number) => void;
		/** trwa wyszukiwanie po kliknięciu – kursor oczekiwania */
		busy?: boolean;
	}
	let { basemap, overlays, area, parcel, flyTo, onview, cross = null, onpick, busy = false }: Props = $props();

	let container: HTMLDivElement;
	let L: typeof Leaflet;
	let map = $state<Leaflet.Map | null>(null);
	let mapCrs = $state<MapCrs>('web');
	let crs: Record<MapCrs, Leaflet.CRS>;
	// Warstwy należące do bieżącej instancji mapy (nie reaktywne)
	let baseLayer: Leaflet.Layer | null = null;
	let baseId = '';
	const overlayLayers = new Map<string, Leaflet.TileLayer.WMS>();
	let selection: Leaflet.LayerGroup | null = null;
	let lastFly: Props['flyTo'] = null;

	const POLAND = (): Leaflet.LatLngBounds => L.latLngBounds([48.6, 13.6], [55.2, 24.6]);
	/**
	 * Widok startowy: Stadion Narodowy w Warszawie. Ewidencja pokazuje budynki od skali 1:2500
	 * (≈ 0,7 m/px). Kafle WMS pobierane są z pełnego poziomu (zaokrąglenie), więc start na poziomie 17,5
	 * (kafle z poziomu 18) – najdalej, jak się da, z widocznymi budynkami i działkami.
	 */
	const START = { center: [52.2395, 21.0455] as [number, number], resolution: 0.55 };
	const EARTH_RES0 = 156543.03392804097; // m/px na równiku dla zoomu 0 (kafle 256 px)

	/** Układ PL-1992 dla Leaflet: proj4 + siatka kafli WMTS GUGiK */
	function pl1992Crs(): Leaflet.CRS {
		const p = proj4('EPSG:4326', PL1992);
		const [ox, oy] = PL1992_GRID.origin;
		// L.CRS.Earth – daje odległości na elipsoidzie (potrzebne m.in. kontrolce skali)
		return L.Util.extend({}, L.CRS.Earth, {
			code: 'EPSG:2180',
			wrapLng: undefined,
			projection: {
				project: (ll: Leaflet.LatLng) => L.point(p.forward([ll.lng, ll.lat]) as [number, number]),
				unproject: (pt: Leaflet.Point) => {
					const [lng, lat] = p.inverse([pt.x, pt.y]);
					return L.latLng(lat, lng);
				},
				bounds: L.bounds([ox, 0], [ox + 1_000_000, oy])
			},
			transformation: new L.Transformation(1, -ox, -1, oy),
			scale: (z: number) => 1 / pl1992Resolution(z),
			zoom: (s: number) => pl1992Zoom(1 / s),
			infinite: false
		}) as unknown as Leaflet.CRS;
	}

	/** Zoom mapy odpowiadający rozdzielczości terenowej (m/px) */
	function zoomFor(c: MapCrs, res: number, lat: number): number {
		return c === 'pl1992'
			? pl1992Zoom(res)
			: Math.log2((EARTH_RES0 * Math.cos((lat * Math.PI) / 180)) / res);
	}

	function resolutionOf(m: Leaflet.Map): number {
		const c = m.getSize().divideBy(2);
		return m.containerPointToLatLng(c).distanceTo(m.containerPointToLatLng(c.add([100, 0]))) / 100;
	}

	function emit() {
		if (!map) return;
		const b = map.getBounds();
		onview({ west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() }, resolutionOf(map));
	}

	/** Tworzy mapę w danym układzie (Leaflet nie zmienia układu w locie – mapę tworzymy od nowa) */
	function createMap(c: MapCrs, center: Leaflet.LatLngExpression, res: number) {
		map?.remove();
		baseLayer = null;
		baseId = '';
		overlayLayers.clear();
		const lat = L.latLng(center).lat;
		const m = L.map(container, {
			crs: crs[c],
			zoomControl: false,
			minZoom: c === 'pl1992' ? 2 : 5,
			maxZoom: c === 'pl1992' ? 19 : 20,
			maxBounds: c === 'pl1992' ? POLAND().pad(0.15) : L.latLngBounds([44, 5], [59, 33]),
			maxBoundsViscosity: 0.8,
			// PL-1992: tylko pełne poziomy (ostre kafle WMTS); OSM: co pół poziomu
			zoomSnap: c === 'pl1992' ? 1 : 0.5
		});
		m.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
		L.control.zoom({ position: 'topright', zoomInTitle: 'Przybliż', zoomOutTitle: 'Oddal' }).addTo(m);
		L.control.scale({ imperial: false, position: 'bottomright' }).addTo(m);
		const z = zoomFor(c, res, lat);
		m.setView(center, c === 'pl1992' ? Math.round(z) : Math.round(z * 2) / 2, { animate: false });
		selection = L.layerGroup().addTo(m);
		m.on('moveend', emit);
		m.on('click', (e: Leaflet.LeafletMouseEvent) => onpick?.(e.latlng.lng, e.latlng.lat));
		mapCrs = c;
		map = m;
		emit();
	}

	onMount(() => {
		let alive = true;
		import('leaflet').then((mod) => {
			if (!alive) return;
			L = (mod as unknown as { default?: typeof Leaflet }).default ?? mod;
			crs = { web: L.CRS.EPSG3857, pl1992: pl1992Crs() };
			// Start: centrum Warszawy w przybliżeniu, w którym widać już działki z ewidencji
			createMap('web', START.center, START.resolution);
		});
		return () => {
			alive = false;
			try {
				map?.remove();
			} catch {
				// mapa mogła już zostać usunięta
			}
		};
	});

	// Podkład – w razie potrzeby zmiana układu mapy
	$effect(() => {
		const def = BASEMAPS.find((b) => b.id === basemap) ?? BASEMAPS[0];
		if (!map) return;
		const current = map;
		untrack(() => {
			const need = def.crs;
			if (need !== mapCrs) {
				createMap(need, current.getCenter(), resolutionOf(current));
				return; // efekt wykona się ponownie dla nowej mapy
			}
			if (baseId === def.id) return;
			if (baseLayer) current.removeLayer(baseLayer);
			baseLayer = null;
			baseId = def.id;
			if (def.url) {
				baseLayer = L.tileLayer(def.url, {
					tileSize: def.tileSize ?? 512,
					minNativeZoom: def.minNativeZoom,
					maxNativeZoom: def.maxNativeZoom,
					zoomOffset: def.zoomOffset ?? 0,
					maxZoom: 20,
					attribution: def.attribution,
					bounds: def.crs === 'pl1992' ? POLAND() : undefined,
					crossOrigin: true,
					className: def.className ?? ''
				})
					.addTo(current)
					.bringToBack();
			}
		});
	});

	// Nakładki WMS (działają w obu układach – WMS 1.1.1, kolejność osi x = E, y = N)
	$effect(() => {
		const wanted = overlays;
		const c = mapCrs;
		if (!map) return;
		const current = map;
		untrack(() => {
			for (const o of OVERLAYS) {
				const on = wanted.includes(o.id);
				const layer = overlayLayers.get(o.id);
				if (on && !layer) {
					const wms = L.tileLayer.wms(o.url, {
						layers: o.layers,
						format: 'image/png',
						transparent: true,
						version: '1.1.1',
						styles: '',
						tileSize: 512,
						// próg ułamkowy – mapa ma przybliżenie co pół poziomu (np. budynki od 17,06)
						minZoom: zoomFor(c, o.maxResolution, current.getCenter().lat),
						maxZoom: 20,
						bounds: POLAND(),
						attribution: o.attribution,
						opacity: o.opacity ?? 1,
						// nakładki nad podkładem, w kolejności z listy OVERLAYS
						zIndex: 10 + OVERLAYS.indexOf(o)
					});
					wms.addTo(current);
					overlayLayers.set(o.id, wms);
				} else if (!on && layer) {
					current.removeLayer(layer);
					overlayLayers.delete(o.id);
				}
			}
		});
	});

	// Obszar eksportu (ramka + przyciemnienie poza nią) i obrys działki
	$effect(() => {
		const a = area;
		const p = parcel;
		const c = cross;
		if (!map || !selection) return;
		const group = selection;
		untrack(() => {
			group.clearLayers();
			if (a) {
				const ring: Leaflet.LatLngExpression[] = [
					[a.south, a.west],
					[a.south, a.east],
					[a.north, a.east],
					[a.north, a.west]
				];
				L.polygon(
					[
						[
							[40, 0],
							[40, 40],
							[65, 40],
							[65, 0]
						],
						ring
					],
					{ stroke: false, fillColor: '#0b0f14', fillOpacity: 0.28, interactive: false }
				).addTo(group);
				L.polygon(ring, { color: '#f5b700', weight: 2, dashArray: '6 4', fill: false, interactive: false }).addTo(group);
			}
			if (p) L.geoJSON(p, { style: { color: '#f5b700', weight: 3.5, fill: false }, interactive: false }).addTo(group);
			if (c)
				L.marker([c[1], c[0]], {
					icon: L.divIcon({ className: 'srodek-arkusza', iconSize: [28, 28], iconAnchor: [14, 14] }),
					interactive: false,
					keyboard: false
				}).addTo(group);
		});
	});

	// Przelot do wyniku wyszukiwania (raz na żądanie – także po zmianie układu mapy)
	$effect(() => {
		const f = flyTo;
		if (!map || !f || f === lastFly) return;
		lastFly = f;
		const current = map;
		untrack(() => {
			if (f.bounds) {
				const b = f.bounds;
				current.flyToBounds(
					[
						[b.south, b.west],
						[b.north, b.east]
					],
					{ padding: [60, 60], maxZoom: mapCrs === 'pl1992' ? 17 : 19, duration: 1 }
				);
			} else if (f.center) {
				const [lon, lat] = f.center;
				current.flyTo([lat, lon], Math.round(zoomFor(mapCrs, f.resolution ?? 0.6, lat)), { duration: 1 });
			}
		});
	});
</script>

<div class="map" class:busy bind:this={container}></div>

<style>
	.map {
		position: absolute;
		inset: 0;
		background: #f2f1ec;
	}
	/* Klik wybiera działkę – kursor celownika zamiast „rączki” */
	.map {
		cursor: crosshair;
	}
	.map:global(.leaflet-dragging) {
		cursor: grabbing;
	}
	.map.busy,
	.map.busy :global(*) {
		cursor: progress !important;
	}
	/* Krzyż w środku arkusza */
	.map :global(.srodek-arkusza) {
		background:
			linear-gradient(#d61f1f, #d61f1f) center / 2px 100% no-repeat,
			linear-gradient(#d61f1f, #d61f1f) center / 100% 2px no-repeat;
		filter: drop-shadow(0 0 1px #fff) drop-shadow(0 0 1px #fff);
	}
	/* Jasny podkład: wyciszone kafle OSM */
	.map :global(.podklad-jasny) {
		filter: grayscale(1) contrast(0.72) brightness(1.14);
	}
	.map :global(.leaflet-control-attribution) {
		font-size: 11px;
	}
	.map :global(.leaflet-control-zoom a) {
		color: #14161a;
	}
</style>
