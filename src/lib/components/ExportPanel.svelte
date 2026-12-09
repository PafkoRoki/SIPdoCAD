<script lang="ts">
	// Panel eksportu: obszar, warstwy, ustawienia CAD, pobieranie DXF
	import { boundsSizeMeters, bufferBounds } from '$lib/gugik/crs';
	import { DEFAULT_OPTIONS, MAX_SIDE_M, fromQuery, toQuery } from '$lib/gugik/request';
	import type { ExportResult } from '$lib/gugik/export.worker';
	import { OVERLAYS } from './layers';
	import { SHEET_FORMATS, SHEET_MM, drawingSizeM, sheetBounds, type SheetFormat, type SheetOrientation } from '$lib/gugik/sheet';
	import type { Bounds, ExportLayer, ExportOptions } from '$lib/gugik/types';
	import type * as GJ from 'geojson';

	interface Props {
		view: Bounds | null;
		/** rozdzielczość mapy w m/px */
		resolution: number;
		/** zasięg wybranej działki */
		parcelBounds: Bounds | null;
		parcelLabel: string;
		/** obrys wybranej działki (WGS84) – wyróżniany w DXF */
		parcelGeometry: GJ.Polygon | GJ.MultiPolygon | null;
		/** środek geometryczny wybranej działki [lon, lat] */
		parcelCenter: [number, number] | null;
		/** odznaczenie działki */
		onclearparcel: () => void;
		/** aktualny obszar eksportu – do narysowania na mapie */
		area: Bounds | null;
		/** wybrane warstwy eksportu – pokazywane na mapie */
		layers: ExportLayer[];
		/** środek arkusza [lon, lat] – krzyż na mapie; null poza trybem arkusza */
		sheetCenter: [number, number] | null;
	}
	let {
		view,
		resolution,
		parcelBounds,
		parcelLabel,
		parcelCenter,
		parcelGeometry,
		onclearparcel,
		area = $bindable(),
		layers = $bindable(),
		sheetCenter = $bindable()
	}: Props = $props();

	let mode = $state<'widok' | 'dzialka' | 'arkusz'>('widok');
	let sheetFormat = $state<SheetFormat>('A3');
	let sheetOrientation = $state<SheetOrientation>('poziom');
	const sheet = $derived({ format: sheetFormat, orientation: sheetOrientation });
	let buffer = $state(50);
	let opts = $state({ ...DEFAULT_OPTIONS });
	// Wybór warstw → podgląd na mapie
	$effect(() => {
		layers = [...opts.layers];
	});
	/** Czy podgląd warstwy jest widoczny przy obecnym przybliżeniu */
	const hiddenAtZoom = (id: ExportLayer) =>
		OVERLAYS.some((o) => o.forLayers?.includes(id) && resolution > o.maxResolution);

	let busy = $state(false);
	let error = $state('');
	let summary = $state('');
	let warnings = $state<string[]>([]);

	// Po wybraniu działki przełącz na tryb „działka + otoczenie” (arkusz zostaje – wyśrodkuje się na działce)
	$effect(() => {
		if (parcelBounds && mode !== 'arkusz') mode = 'dzialka';
	});

	/** Środek arkusza: środek geometryczny wybranej działki albo środek widoku mapy */
	const center = $derived.by((): [number, number] | null => {
		if (parcelCenter) return parcelCenter;
		const b = view;
		return b ? [(b.west + b.east) / 2, (b.south + b.north) / 2] : null;
	});

	$effect(() => {
		sheetCenter = mode === 'arkusz' ? center : null;
		if (mode === 'arkusz') area = center ? sheetBounds(center, sheet, opts.scale) : null;
		else area = mode === 'dzialka' && parcelBounds ? bufferBounds(parcelBounds, buffer) : view;
	});
	const sheetSize = $derived(drawingSizeM(sheet, opts.scale));

	const size = $derived(area ? boundsSizeMeters(area) : null);
	const tooBig = $derived(!!size && (size.width > MAX_SIDE_M || size.height > MAX_SIDE_M));
	const tooFar = $derived(mode === 'widok' && resolution > 15);

	type LayerDef = { id: ExportLayer; label: string; desc: string; swatch: string };
	const GROUPS: { title: string; layers: LayerDef[] }[] = [
		{
			title: 'Ewidencja i adresy',
			layers: [
				{ id: 'dzialki', label: 'Działki', desc: 'granice i numery (EGiB)', swatch: 'var(--parcel)' },
				{ id: 'budynki', label: 'Budynki', desc: 'obrysy, funkcja i kondygnacje (EGiB)', swatch: 'var(--building)' },
				{ id: 'adresy', label: 'Punkty adresowe', desc: 'numery porządkowe (PRG)', swatch: '#b04fd6' },
				{ id: 'obreby', label: 'Obręby i gminy', desc: 'granice z nazwami (PRG)', swatch: '#2e9d5b' }
			]
		},
		{
			title: 'Otoczenie',
			layers: [
				{ id: 'ulice', label: 'Ulice', desc: 'osie z nazwami (PRG)', swatch: '#6b7280' },
				{ id: 'pokrycie', label: 'Pokrycie terenu', desc: 'zabudowa, drogi, zieleń, wody (BDOT10k, 2020)', swatch: '#8fb996' },
				{ id: 'przyroda', label: 'Ochrona przyrody', desc: 'rezerwaty, Natura 2000, pomniki przyrody (GDOŚ)', swatch: '#3f7d20' }
			]
		},
		{
			title: 'Teren (NMT – pobieranie 1–2 min)',
			layers: [
				{ id: 'warstwice', label: 'Warstwice', desc: 'z rzędną, co piąta opisana', swatch: '#c07a2c' },
				{ id: 'teren3d', label: 'Model terenu 3D', desc: 'siatka 3DFACE; bryły budynków stają na terenie', swatch: '#a0522d' }
			]
		}
	];
	const needsNmt = $derived(opts.layers.includes('warstwice') || opts.layers.includes('teren3d'));

	function toggle(id: ExportLayer) {
		opts.layers = opts.layers.includes(id) ? opts.layers.filter((l) => l !== id) : [...opts.layers, id];
	}

	const fmt = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(2).replace('.', ',')} km` : `${Math.round(m)} m`);

	async function download() {
		if (!area) return;
		busy = true;
		error = '';
		summary = '';
		warnings = [];
		try {
			// Walidacja jak dawniej na serwerze (zakres, rozmiar obszaru, warstwy)
			const checked = fromQuery(
				toQuery({
					...$state.snapshot(opts),
					bounds: area,
					sheet: mode === 'arkusz' ? { ...sheet } : null
				} as ExportOptions)
			);
			if (typeof checked === 'string') throw new Error(checked);

			// Pobranie i DXF w Web Workerze – w przeglądarce, bez serwera aplikacji
			const result = await new Promise<ExportResult>((resolve, reject) => {
				const w = new Worker(new URL('$lib/gugik/export.worker.ts', import.meta.url), { type: 'module' });
				w.onmessage = (e: MessageEvent<ExportResult>) => {
					resolve(e.data);
					w.terminate();
				};
				w.onerror = (e) => {
					reject(new Error(e.message || 'Błąd przetwarzania'));
					w.terminate();
				};
				// obrys wybranej działki nie przechodzi przez parametry zapytania – dołączany osobno
				w.postMessage({ ...checked, selectedParcel: parcelGeometry ? $state.snapshot(parcelGeometry) : null });
			});
			if (!result.ok) throw new Error(result.error);

			const name = `sip-do-cad_${result.epsg}_${result.fetchedAt.slice(0, 10)}.dxf`;
			const a = document.createElement('a');
			a.href = URL.createObjectURL(new Blob([result.dxf], { type: 'application/dxf' }));
			a.download = name;
			a.click();
			setTimeout(() => URL.revokeObjectURL(a.href), 1000);

			const s = result.stats;
			const crs = result.crsName;
			const ci = result.contourInterval;
			const parts = [
				opts.layers.includes('dzialki') && `działki: ${s.parcels}`,
				opts.layers.includes('budynki') && `budynki: ${s.buildings}`,
				opts.layers.includes('adresy') && `adresy: ${s.addresses}`,
				opts.layers.includes('obreby') && `obręby/gminy: ${s.districts}`,
				opts.layers.includes('ulice') && `ulice: ${s.streets}`,
				opts.layers.includes('pokrycie') && `pokrycie terenu: ${s.landcover}`,
				opts.layers.includes('przyroda') && `ochrona przyrody: ${s.nature}`,
				opts.layers.includes('warstwice') && `warstwice: ${s.contours} (co ${ci} m)`,
				opts.layers.includes('teren3d') && `teren 3D: ${s.terrain} ścian`
			].filter(Boolean);
			summary = `${parts.join(' · ')} — ${crs}`;
			warnings = result.warnings;
		} catch (e) {
			error = (e as Error).message;
		} finally {
			busy = false;
		}
	}
</script>

<section>
	<h2><span class="step">1</span> Obszar</h2>
	<div class="seg" role="radiogroup" aria-label="Obszar eksportu">
		<button role="radio" aria-checked={mode === 'widok'} class:on={mode === 'widok'} onclick={() => (mode = 'widok')}>
			Widok mapy
		</button>
		<button
			role="radio"
			aria-checked={mode === 'dzialka'}
			class:on={mode === 'dzialka'}
			disabled={!parcelBounds}
			title={parcelBounds ? '' : 'Najpierw wyszukaj działkę'}
			onclick={() => (mode = 'dzialka')}
		>
			Działka
		</button>
		<button role="radio" aria-checked={mode === 'arkusz'} class:on={mode === 'arkusz'} onclick={() => (mode = 'arkusz')}>
			Arkusz
		</button>
	</div>

	{#if parcelBounds && mode !== 'widok'}
		<p class="parcel">
			<span>{parcelLabel}</span>
			<button class="link" onclick={onclearparcel} title="Odznacz działkę – arkusz wróci na środek mapy">Odznacz</button>
		</p>
	{/if}

	{#if mode === 'dzialka' && parcelBounds}
		<label class="range">
			<span>Otoczenie</span>
			<input type="range" min="0" max="500" step="10" bind:value={buffer} />
			<output>{buffer} m</output>
		</label>
	{/if}

	{#if mode === 'arkusz'}
		<div class="sheet">
			<label class="row">
				<span>Format</span>
				<select bind:value={sheetFormat}>
					{#each [['Szereg A', 'A'], ['Szereg B', 'B']] as [group, prefix] (prefix)}
						<optgroup label={group}>
							{#each SHEET_FORMATS.filter((f) => f.startsWith(prefix)) as f (f)}
								<option value={f}>{f} · {SHEET_MM[f][0]} × {SHEET_MM[f][1]} mm</option>
							{/each}
						</optgroup>
					{/each}
				</select>
			</label>
			<div class="row">
				<span>Orientacja</span>
				<div class="seg small" role="radiogroup" aria-label="Orientacja arkusza">
					<button role="radio" aria-checked={sheetOrientation === 'pion'} class:on={sheetOrientation === 'pion'} onclick={() => (sheetOrientation = 'pion')}>Pion</button>
					<button role="radio" aria-checked={sheetOrientation === 'poziom'} class:on={sheetOrientation === 'poziom'} onclick={() => (sheetOrientation = 'poziom')}>Poziom</button>
				</div>
			</div>
			<label class="row">
				<span>Skala</span>
				<select bind:value={opts.scale}>
					<option value={250}>1:250</option>
					<option value={500}>1:500</option>
					<option value={1000}>1:1000</option>
					<option value={2000}>1:2000</option>
				</select>
			</label>
			<p class="muted">
				Pole rysunku {fmt(sheetSize[0])} × {fmt(sheetSize[1])} w terenie.
				{#if tooBig}<strong class="bad">Za duży obszar – wybierz mniejszy format albo skalę.</strong>{/if}
				{#if parcelBounds}
					Środek arkusza w środku geometrycznym działki – kliknij inną działkę, aby go przenieść.
				{:else}
					Środek arkusza w środku mapy – przesuń mapę albo kliknij działkę, aby wyśrodkować na niej arkusz.
				{/if}
			</p>
		</div>
	{:else if tooFar}
		<p class="muted">Przybliż mapę do interesującego Cię miejsca albo wyszukaj działkę.</p>
	{:else if size}
		<p class="size" class:bad={tooBig}>
			{fmt(size.width)} × {fmt(size.height)}
			{#if tooBig}— za duży, maks. {MAX_SIDE_M / 1000} × {MAX_SIDE_M / 1000} km{/if}
		</p>
	{/if}
</section>

<section>
	<h2><span class="step">2</span> Warstwy</h2>
	{#each GROUPS as g (g.title)}
		<p class="group">{g.title}</p>
		<ul class="layers">
			{#each g.layers as l (l.id)}
				<li>
					<label>
						<input type="checkbox" checked={opts.layers.includes(l.id)} onchange={() => toggle(l.id)} />
						<span class="sw" style:background={l.swatch}></span>
						<span class="txt"
							><strong>{l.label}</strong><small>{l.desc}</small>
							{#if opts.layers.includes(l.id) && hiddenAtZoom(l.id)}<small class="zoomhint">na mapie widoczne po przybliżeniu</small>{/if}</span
						>
					</label>
				</li>
			{/each}
		</ul>
	{/each}
	{#if opts.layers.includes('warstwice')}
		<label class="row">
			<span>Cięcie warstwic</span>
			<select bind:value={opts.contourInterval}>
				<option value={0}>automatycznie</option>
				<option value={0.5}>0,5 m</option>
				<option value={1}>1 m</option>
				<option value={2}>2 m</option>
				<option value={5}>5 m</option>
				<option value={10}>10 m</option>
			</select>
		</label>
	{/if}
</section>

<section>
	<h2><span class="step">3</span> Plik CAD</h2>
	<label class="row">
		<span>Układ</span>
		<select bind:value={opts.crs}>
			<option value="pl2000">PL-2000 (strefa automatycznie)</option>
			<option value="pl1992">PL-1992</option>
		</select>
	</label>
	<label class="row">
		<span>Współrzędne</span>
		<select bind:value={opts.origin}>
			<option value="global">globalne (AutoCAD, GIS)</option>
			<option value="local">lokalne od punktu bazowego (Revit)</option>
		</select>
	</label>
	{#if mode !== 'arkusz'}
		<label class="row">
			<span>Teksty dla skali</span>
			<select bind:value={opts.scale}>
				<option value={250}>1:250</option>
				<option value={500}>1:500</option>
				<option value={1000}>1:1000</option>
				<option value={2000}>1:2000</option>
			</select>
		</label>
	{/if}
	<label class="check"><input type="checkbox" bind:checked={opts.northArrow} /> Strzałka północy</label>

	{#if opts.layers.includes('budynki')}
		<label class="check"><input type="checkbox" bind:checked={opts.hatchBuildings} /> Wypełnienie budynków</label>
		<label class="check"><input type="checkbox" bind:checked={opts.buildings3d} /> Bryły 3D budynków</label>
		{#if opts.buildings3d}
			<label class="row sub">
				<span>Wysokość kondygnacji</span>
				<select bind:value={opts.floorHeight}>
					<option value={2.8}>2,8 m</option>
					<option value={3}>3,0 m</option>
					<option value={3.3}>3,3 m</option>
					<option value={4}>4,0 m</option>
				</select>
			</label>
		{/if}
	{/if}
</section>

<div class="cta">
	<button class="primary" disabled={busy || !area || tooBig || tooFar || !opts.layers.length} onclick={download}>
		{#if busy}<span class="spin"></span> Pobieranie z GUGiK…{:else}Pobierz DXF{/if}
	</button>
	{#if busy && needsNmt}<p class="muted">Model terenu GUGiK odpowiada wolno – to może potrwać 1–2 minuty.</p>{/if}
	{#if summary}<p class="ok">✓ {summary}</p>{/if}
	{#if error}<p class="err">{error}</p>{/if}
	{#each warnings as w (w)}<p class="warn">{w}</p>{/each}
</div>

<style>
	section {
		padding: 16px 0;
		border-top: 1px solid var(--line);
	}
	h2 {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0 0 12px;
		font-size: 13px;
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--ink-2);
	}
	.step {
		display: inline-grid;
		place-items: center;
		width: 20px;
		height: 20px;
		border-radius: 50%;
		background: var(--ink);
		color: var(--surface);
		font-size: 11px;
	}
	.seg {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		padding: 3px;
		border-radius: var(--radius-sm);
		background: var(--surface-2);
	}
	.seg button {
		height: 34px;
		border: 0;
		border-radius: 6px;
		background: none;
		font-size: 13.5px;
		font-weight: 600;
		color: var(--ink-2);
		cursor: pointer;
	}
	.seg button.on {
		background: var(--surface);
		color: var(--ink);
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.12);
	}
	.seg.small {
		grid-template-columns: 1fr 1fr;
	}
	.seg.small button {
		height: 28px;
		font-size: 13px;
	}
	.sheet {
		margin-top: 4px;
	}
	.seg button:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}
	.parcel {
		display: flex;
		gap: 10px;
		align-items: baseline;
		justify-content: space-between;
		margin: 10px 0 0;
		font-size: 13px;
		color: var(--ink-2);
	}
	.link {
		flex: none;
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink-2);
		font: inherit;
		text-decoration: underline;
		cursor: pointer;
	}
	.muted {
		margin: 10px 0 0;
		font-size: 13px;
		color: var(--ink-3);
	}
	.size {
		margin: 10px 0 0;
		font-family: var(--mono);
		font-size: 13px;
		color: var(--ink-2);
	}
	.size.bad,
	strong.bad {
		color: var(--danger);
	}
	.range {
		display: grid;
		grid-template-columns: auto 1fr 52px;
		align-items: center;
		gap: 10px;
		margin-top: 10px;
		font-size: 13.5px;
	}
	.range output {
		font-family: var(--mono);
		text-align: right;
	}
	input[type='range'] {
		accent-color: var(--ink);
	}
	.group {
		margin: 12px 0 4px;
		font-size: 12px;
		font-weight: 600;
		color: var(--ink-3);
	}
	.group:first-of-type {
		margin-top: 0;
	}
	.layers {
		display: grid;
		gap: 4px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.layers label {
		display: grid;
		grid-template-columns: auto auto 1fr;
		align-items: center;
		gap: 10px;
		padding: 8px;
		border-radius: var(--radius-sm);
		cursor: pointer;
	}
	.layers label:hover {
		background: var(--surface-2);
	}
	.sw {
		width: 12px;
		height: 12px;
		border-radius: 3px;
	}
	.txt {
		display: grid;
	}
	.txt small.zoomhint {
		color: var(--warn);
	}
	.txt small {
		font-size: 12.5px;
		color: var(--ink-3);
	}
	input[type='checkbox'] {
		width: 16px;
		height: 16px;
		accent-color: var(--ink);
	}
	.row {
		display: grid;
		grid-template-columns: 1fr 1.4fr;
		align-items: center;
		gap: 10px;
		margin-top: 8px;
		font-size: 13.5px;
	}
	.row.sub {
		padding-left: 26px;
	}
	select {
		height: 34px;
		padding: 0 8px;
		border: 1px solid var(--line);
		border-radius: 6px;
		background: var(--surface);
	}
	.check {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-top: 10px;
		font-size: 13.5px;
	}
	.cta {
		position: sticky;
		bottom: 0;
		padding: 14px 0 4px;
		background: linear-gradient(transparent, var(--surface) 14px);
	}
	.primary {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 10px;
		width: 100%;
		height: 48px;
		border: 0;
		border-radius: var(--radius-sm);
		background: var(--ink);
		color: var(--surface);
		font-size: 15px;
		font-weight: 700;
		cursor: pointer;
		transition: transform 0.1s, opacity 0.15s;
	}
	.primary:active:not(:disabled) {
		transform: scale(0.99);
	}
	.primary:disabled {
		opacity: 0.4;
		cursor: not-allowed;
	}
	.spin {
		width: 16px;
		height: 16px;
		border: 2px solid color-mix(in srgb, var(--surface) 40%, transparent);
		border-top-color: var(--surface);
		border-radius: 50%;
		animation: s 0.8s linear infinite;
	}
	@keyframes s {
		to {
			transform: rotate(360deg);
		}
	}
	.ok,
	.err,
	.warn {
		margin: 10px 0 0;
		font-size: 13px;
	}
	.ok {
		color: var(--ok);
	}
	.err {
		color: var(--danger);
	}
	.warn {
		color: var(--warn);
	}
</style>
