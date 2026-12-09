<script lang="ts">
	import MapView from '$lib/components/MapView.svelte';
	import Search from '$lib/components/Search.svelte';
	import AdminFilter from '$lib/components/AdminFilter.svelte';
	import ExportPanel from '$lib/components/ExportPanel.svelte';
	import LayerSwitcher from '$lib/components/LayerSwitcher.svelte';
	import { base } from '$app/paths';
	import Seo from '$lib/components/Seo.svelte';
	import { SITE } from '$lib/site';
	import { overlaysFor } from '$lib/components/layers';
	import { parcelAt } from '$lib/gugik/search';
	import type { Bounds, ExportLayer, SearchResult } from '$lib/gugik/types';

	let basemap = $state('jasny');
	// Na mapie: warstwy wybrane do eksportu + ręcznie włączony podgląd (uzbrojenie, MPZP)
	let exportLayers = $state<ExportLayer[]>([]);
	let previewOnly = $state<string[]>([]);
	const overlays = $derived([...overlaysFor(exportLayers), ...previewOnly]);
	let view = $state<Bounds | null>(null);
	let resolution = $state(0.55);
	let area = $state<Bounds | null>(null);
	let parcel = $state<SearchResult | null>(null);
	let flyTo = $state<{ center?: [number, number]; resolution?: number; bounds?: Bounds } | null>(null);
	let sheetOpen = $state(true);
	let sheetCenter = $state<[number, number] | null>(null);
	let picking = $state(false);
	let pickMsg = $state('');
	let pickSeq = 0;
	let msgTimer: ReturnType<typeof setTimeout> | undefined;

	function flash(msg: string) {
		pickMsg = msg;
		clearTimeout(msgTimer);
		msgTimer = setTimeout(() => (pickMsg = ''), 3500);
	}

	/** Klik w mapę: działka z ULDK w tym punkcie – zaznaczenie i (w trybie arkusza) wyśrodkowanie arkusza */
	async function onPick(lon: number, lat: number) {
		if (resolution > 5) return flash('Przybliż mapę, aby wybrać działkę kliknięciem.');
		const seq = ++pickSeq;
		picking = true;
		try {
			const r = await parcelAt(lon, lat);
			if (seq !== pickSeq) return;
			if (r) parcel = r;
			else flash('W tym miejscu nie znaleziono działki.');
		} catch {
			if (seq === pickSeq) flash('Nie udało się pobrać działki z ULDK – spróbuj ponownie.');
		} finally {
			if (seq === pickSeq) picking = false;
		}
	}

	function onSelect(r: SearchResult) {
		if (r.kind === 'dzialka' && r.bounds) {
			parcel = r;
			flyTo = { bounds: r.bounds };
		} else {
			parcel = null;
			flyTo = { center: [r.lon, r.lat], resolution: r.kind === 'miejscowosc' ? 4 : 0.5 };
		}
	}
</script>

<Seo
	title="SIP do CAD – działki, budynki i mapa z GUGiK do DXF (PL-2000)"
	description="Bezpłatne narzędzie dla architektów: działki z numerami, budynki, adresy, ulice, pokrycie terenu, ochrona przyrody i warstwice z usług GUGiK do pliku DXF w PL-2000 lub PL-1992. Arkusz A0–A4 i B0–B4 w skali."
	path="/"
/>

<div class="app">
	<aside class:collapsed={!sheetOpen}>
		<button class="grab" aria-label={sheetOpen ? 'Zwiń panel' : 'Rozwiń panel'} onclick={() => (sheetOpen = !sheetOpen)}></button>
		<header>
			<img src="{base}/icon-192.png" alt="" width="46" height="46" />
			<div>
				<h1>{SITE.name}</h1>
				<p>Dane GUGiK prosto do CAD</p>
			</div>
		</header>
		<Search onselect={onSelect} />
		<AdminFilter onparcel={onSelect} onfly={(b) => (flyTo = { bounds: b })} />
		<div class="scroll">
			<ExportPanel
				{view}
				{resolution}
				parcelBounds={parcel?.bounds ?? null}
				parcelLabel={parcel ? `${parcel.label} — ${parcel.detail}` : ''}
				parcelCenter={parcel ? [parcel.lon, parcel.lat] : null}
				parcelGeometry={parcel?.geometry ?? null}
				onclearparcel={() => (parcel = null)}
				bind:area
				bind:layers={exportLayers}
				bind:sheetCenter
			/>
			<footer>
				<a href="{base}/o-narzedziu">O narzędziu</a>
				<a href="{base}/informacje-prawne">Informacje prawne i prywatność</a>
				<span>Dane: Główny Urząd Geodezji i Kartografii</span>
			</footer>
		</div>
	</aside>

	<main>
		<MapView
			{basemap}
			{overlays}
			{area}
			parcel={parcel?.geometry ?? null}
			{flyTo}
			cross={sheetCenter}
			onpick={onPick}
			busy={picking}
			onview={(b, r) => ((view = b), (resolution = r))}
		/>
		{#if pickMsg}<p class="toast" role="status">{pickMsg}</p>{/if}
		<LayerSwitcher bind:basemap bind:previewOnly {resolution} />
	</main>
</div>

<style>
	.app {
		display: grid;
		grid-template-columns: 380px 1fr;
		height: 100dvh;
	}
	aside {
		display: flex;
		flex-direction: column;
		gap: 14px;
		min-height: 0;
		padding: 18px 20px 0;
		background: var(--surface);
		border-right: 1px solid var(--line);
		z-index: 10;
	}
	header {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	h1 {
		margin: 0;
		font-size: 20px;
		font-weight: 800;
		letter-spacing: -0.01em;
	}
	header p {
		margin: 0;
		font-size: 13px;
		color: var(--ink-3);
	}
	.scroll {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		margin: 0 -20px;
		padding: 0 20px;
	}
	footer {
		display: grid;
		gap: 4px;
		padding: 18px 0 20px;
		font-size: 12px;
		color: var(--ink-3);
	}
	main {
		position: relative;
		min-width: 0;
		/* warstwy Leaflet (z-index do 1000) zamknięte w kontenerze mapy */
		isolation: isolate;
	}
	.grab {
		display: none;
	}

	/* Telefon: mapa na górze, panel jako wysuwany arkusz */
	@media (max-width: 760px) {
		.app {
			grid-template-columns: 1fr;
		}
		main {
			position: fixed;
			inset: 0;
		}
		aside {
			position: fixed;
			left: 0;
			right: 0;
			bottom: 0;
			max-height: 78dvh;
			padding: 6px 16px 0;
			border-right: 0;
			border-radius: 16px 16px 0 0;
			box-shadow: 0 -8px 30px rgb(0 0 0 / 0.18);
			transition: transform 0.25s ease;
		}
		aside.collapsed {
			transform: translateY(calc(100% - 132px));
		}
		.grab {
			display: block;
			align-self: center;
			width: 44px;
			height: 18px;
			border: 0;
			background: none;
			cursor: pointer;
			position: relative;
		}
		.grab::after {
			content: '';
			position: absolute;
			left: 6px;
			right: 6px;
			top: 7px;
			height: 4px;
			border-radius: 2px;
			background: var(--line);
		}
		.scroll {
			margin: 0 -16px;
			padding: 0 16px;
		}
	}
	.toast {
		position: absolute;
		left: 50%;
		bottom: 28px;
		z-index: 1000;
		transform: translateX(-50%);
		margin: 0;
		padding: 8px 14px;
		border-radius: 8px;
		background: #1d232b;
		color: #fff;
		font-size: 13px;
		box-shadow: 0 4px 14px rgb(0 0 0 / 0.25);
		pointer-events: none;
	}
</style>
