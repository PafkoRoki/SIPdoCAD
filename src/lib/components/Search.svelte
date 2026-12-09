<script lang="ts">
	// Wyszukiwarka adresów, miejscowości i działek (GUGiK UUG + ULDK)
	import type { SearchResult } from '$lib/gugik/types';
	import { search } from '$lib/gugik/search';

	interface Props {
		onselect: (r: SearchResult) => void;
	}
	let { onselect }: Props = $props();

	let q = $state('');
	let results = $state<SearchResult[]>([]);
	let loading = $state(false);
	let open = $state(false);
	let active = $state(-1);
	let timer: ReturnType<typeof setTimeout>;
	let seq = 0;

	const KIND = { adres: 'Adres', miejscowosc: 'Miejscowość', dzialka: 'Działka' };

	function onInput() {
		clearTimeout(timer);
		active = -1;
		if (q.trim().length < 2) {
			results = [];
			open = false;
			return;
		}
		timer = setTimeout(run, 350);
	}

	async function run() {
		const my = ++seq;
		loading = true;
		try {
			// Wyszukiwanie bezpośrednio w ULDK i UUG (usługi z CORS)
			const data: SearchResult[] = await search(q.trim()).catch(() => []);
			if (my !== seq) return;
			results = data;
			open = true;
		} finally {
			if (my === seq) loading = false;
		}
	}

	function choose(r: SearchResult) {
		onselect(r);
		open = false;
		q = r.label;
	}

	function onKey(e: KeyboardEvent) {
		if (!open || !results.length) {
			if (e.key === 'Enter') run();
			return;
		}
		if (e.key === 'ArrowDown') {
			active = (active + 1) % results.length;
			e.preventDefault();
		} else if (e.key === 'ArrowUp') {
			active = (active - 1 + results.length) % results.length;
			e.preventDefault();
		} else if (e.key === 'Enter') {
			choose(results[Math.max(0, active)]);
			e.preventDefault();
		} else if (e.key === 'Escape') open = false;
	}
</script>

<div class="search">
	<label class="visually-hidden" for="szukaj">Szukaj adresu lub działki</label>
	<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"
		><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg
	>
	<input
		id="szukaj"
		type="search"
		autocomplete="off"
		placeholder="Adres, miejscowość lub działka (np. Zalesie 12/3)"
		bind:value={q}
		oninput={onInput}
		onkeydown={onKey}
		onfocus={() => (open = results.length > 0)}
		role="combobox"
		aria-expanded={open}
		aria-controls="wyniki"
	/>
	{#if loading}<span class="spinner" aria-label="Szukanie"></span>{/if}

	{#if open}
		<ul id="wyniki" role="listbox">
			{#each results as r, i (r.kind + r.label + r.detail)}
				<li role="option" aria-selected={i === active}>
					<button type="button" class:active={i === active} onclick={() => choose(r)}>
						<span class="kind kind-{r.kind}">{KIND[r.kind]}</span>
						<span class="label">{r.label}</span>
						<span class="detail">{r.detail}</span>
					</button>
				</li>
			{:else}
				<li class="empty">Nic nie znaleziono. Dla działki wpisz obręb i numer lub identyfikator TERYT.</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.search {
		position: relative;
	}
	.icon {
		position: absolute;
		left: 12px;
		top: 50%;
		width: 18px;
		height: 18px;
		transform: translateY(-50%);
		fill: none;
		stroke: var(--ink-3);
		stroke-width: 2;
		stroke-linecap: round;
	}
	input {
		width: 100%;
		height: 44px;
		padding: 0 40px 0 40px;
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		outline: none;
		transition: border-color 0.15s, background 0.15s;
	}
	input:focus {
		border-color: var(--ink-3);
		background: var(--surface);
	}
	.spinner {
		position: absolute;
		right: 12px;
		top: 13px;
		width: 18px;
		height: 18px;
		border: 2px solid var(--line);
		border-top-color: var(--ink-2);
		border-radius: 50%;
		animation: spin 0.8s linear infinite;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	ul {
		position: absolute;
		z-index: 20;
		top: calc(100% + 6px);
		left: 0;
		right: 0;
		max-height: 60vh;
		overflow: auto;
		margin: 0;
		padding: 6px;
		list-style: none;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		box-shadow: var(--shadow);
	}
	li button {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 2px 10px;
		width: 100%;
		padding: 8px 10px;
		border: 0;
		border-radius: 6px;
		background: none;
		text-align: left;
		cursor: pointer;
	}
	li button:hover,
	li button.active {
		background: var(--surface-2);
	}
	.kind {
		grid-row: span 2;
		align-self: start;
		margin-top: 2px;
		padding: 1px 6px;
		border-radius: 4px;
		font-size: 11px;
		font-weight: 600;
		background: var(--surface-2);
		color: var(--ink-2);
	}
	.kind-dzialka {
		background: color-mix(in srgb, var(--parcel) 14%, transparent);
		color: var(--parcel);
	}
	.label {
		font-weight: 600;
	}
	.detail {
		font-size: 12.5px;
		color: var(--ink-3);
	}
	.empty {
		padding: 10px;
		font-size: 13px;
		color: var(--ink-3);
	}
</style>
