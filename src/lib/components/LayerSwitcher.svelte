<script lang="ts">
	// Wybór podkładu i warstw podglądu (pływająca karta na mapie)
	import { BASEMAPS, PREVIEW_ONLY } from './layers';

	interface Props {
		basemap: string;
		/** nakładki tylko do podglądu (nie trafiają do eksportu) */
		previewOnly: string[];
		/** rozdzielczość mapy w m/px */
		resolution: number;
	}
	let { basemap = $bindable(), previewOnly = $bindable(), resolution }: Props = $props();
	let open = $state(false);

	function toggle(id: string) {
		previewOnly = previewOnly.includes(id) ? previewOnly.filter((o) => o !== id) : [...previewOnly, id];
	}
</script>

<div class="card" class:open>
	<button class="head" aria-expanded={open} onclick={() => (open = !open)}>
		<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 13 9 5 9-5" /></svg>
		Warstwy mapy
	</button>
	{#if open}
		<div class="body">
			<p class="label">Podkład</p>
			<div class="bases">
				{#each BASEMAPS as b (b.id)}
					<button class:on={basemap === b.id} onclick={() => (basemap = b.id)}>{b.label}</button>
				{/each}
			</div>
			<p class="note">Warstwy zaznaczone do eksportu są pokazywane na mapie automatycznie.</p>
			<p class="label">Tylko podgląd</p>
			{#each PREVIEW_ONLY as o (o.id)}
				<label class="ov">
					<input type="checkbox" checked={previewOnly.includes(o.id)} onchange={() => toggle(o.id)} />
					<span>
						{o.label}
						{#if resolution > o.maxResolution && previewOnly.includes(o.id)}
							<small class="hint">{o.hint}</small>
						{/if}
					</span>
				</label>
			{/each}
		</div>
	{/if}
</div>

<style>
	.card {
		position: absolute;
		top: 12px;
		left: 12px;
		/* nad warstwami Leaflet (panele 400–700, kontrolki 1000) */
		z-index: 1001;
		width: 230px;
		background: var(--surface);
		border-radius: var(--radius);
		box-shadow: var(--shadow);
		overflow: hidden;
	}
	.card:not(.open) {
		width: auto;
	}
	.head {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		padding: 10px 14px;
		border: 0;
		background: none;
		font-size: 13.5px;
		font-weight: 700;
		cursor: pointer;
	}
	.head svg {
		width: 18px;
		height: 18px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linejoin: round;
	}
	.body {
		padding: 0 12px 12px;
	}
	.label {
		margin: 6px 0;
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--ink-3);
	}
	.bases {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 6px;
		margin-bottom: 8px;
	}
	.bases button {
		padding: 7px 6px;
		border: 1px solid var(--line);
		border-radius: 6px;
		background: var(--surface);
		font-size: 12.5px;
		cursor: pointer;
	}
	.bases button.on {
		border-color: var(--ink);
		background: var(--ink);
		color: var(--surface);
		font-weight: 600;
	}
	.ov {
		display: flex;
		align-items: flex-start;
		gap: 8px;
		padding: 5px 0;
		font-size: 13px;
		cursor: pointer;
	}
	.ov input {
		margin-top: 2px;
		accent-color: var(--ink);
	}
	.note {
		margin: 4px 0 8px;
		font-size: 12px;
		color: var(--ink-3);
	}
	.hint {
		display: block;
		color: var(--warn);
		font-size: 11.5px;
	}
</style>
