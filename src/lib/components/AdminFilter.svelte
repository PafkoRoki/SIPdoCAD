<script lang="ts">
	// Wyszukiwanie według jednostek: województwo → powiat → gmina → obręb → numer działki.
	// Każdy wybór przybliża mapę do jednostki; numer działki szukany w wybranym obrębie (ULDK).
	import { WOJEWODZTWA, listUnits, unitExtent, type Unit, type UnitLevel } from '$lib/gugik/admin';
	import { parcelById } from '$lib/gugik/search';
	import type { Bounds, SearchResult } from '$lib/gugik/types';

	interface Props {
		onparcel: (r: SearchResult) => void;
		onfly: (b: Bounds) => void;
	}
	let { onparcel, onfly }: Props = $props();

	type Child = Exclude<UnitLevel, 'wojewodztwo'>;
	const CHILDREN: Child[] = ['powiat', 'gmina', 'obreb'];
	const LABEL: Record<UnitLevel, string> = {
		wojewodztwo: 'Województwo',
		powiat: 'Powiat',
		gmina: 'Gmina',
		obreb: 'Obręb'
	};

	let open = $state(false);
	let picked = $state<Record<UnitLevel, string>>({ wojewodztwo: '', powiat: '', gmina: '', obreb: '' });
	let lists = $state<Record<Child, Unit[]>>({ powiat: [], gmina: [], obreb: [] });
	let loading = $state<Child | null>(null);
	let nr = $state('');
	let message = $state('');
	let searching = $state(false);
	let seq = 0;

	const ORDER: UnitLevel[] = ['wojewodztwo', ...CHILDREN];

	async function pick(level: UnitLevel, code: string) {
		const my = ++seq;
		message = '';
		picked[level] = code;
		// wyczyść niższe poziomy
		const i = ORDER.indexOf(level);
		for (const l of ORDER.slice(i + 1)) {
			picked[l] = '';
			if (l !== 'wojewodztwo') lists[l as Child] = [];
		}
		if (!code) return;
		// przybliżenie mapy do jednostki (bez czekania na listę niższego poziomu)
		unitExtent(level, code)
			.then((b) => my === seq && b && onfly(b))
			.catch(() => {});
		const next = ORDER[i + 1] as Child | undefined;
		if (!next) return;
		loading = next;
		try {
			const units = await listUnits(next, code);
			if (my !== seq) return;
			lists[next] = units;
			if (!units.length) message = `Brak jednostek „${LABEL[next].toLowerCase()}” w wybranej jednostce.`;
		} catch {
			if (my === seq) message = 'Nie udało się pobrać listy jednostek z PRG – spróbuj ponownie.';
		} finally {
			if (my === seq) loading = null;
		}
	}

	async function findParcel(e: SubmitEvent) {
		e.preventDefault();
		const n = nr.trim().replace(/\s+/g, '');
		if (!picked.obreb || !n) return;
		searching = true;
		message = '';
		try {
			const r = await parcelById(`${picked.obreb}.${n}`);
			if (r) onparcel(r);
			else message = `Nie znaleziono działki ${n} w obrębie ${picked.obreb}.`;
		} catch {
			message = 'Nie udało się połączyć z ULDK – spróbuj ponownie.';
		} finally {
			searching = false;
		}
	}

	const unitName = (u: Unit, level: UnitLevel) => (level === 'obreb' && u.name !== u.code ? `${u.name} (${u.code.split('.')[1]})` : u.name);
</script>

<details class="filter" bind:open>
	<summary>Szukaj według jednostek: województwo, gmina, obręb</summary>
	<div class="grid">
		{#each ORDER as level (level)}
			{@const options = level === 'wojewodztwo' ? WOJEWODZTWA : lists[level as Child]}
			{@const disabled = level !== 'wojewodztwo' && !options.length}
			<label>
				<span>{LABEL[level]}</span>
				<select value={picked[level]} {disabled} onchange={(e) => pick(level, e.currentTarget.value)}>
					<option value="">
						{loading === level ? 'Wczytywanie…' : disabled ? '—' : `Wybierz (${options.length})`}
					</option>
					{#each options as u (u.code)}
						<option value={u.code}>{unitName(u, level)}</option>
					{/each}
				</select>
			</label>
		{/each}
		<form class="nr" onsubmit={findParcel}>
			<label>
				<span>Nr działki</span>
				<input bind:value={nr} placeholder="np. 12/2" disabled={!picked.obreb} autocomplete="off" />
			</label>
			<button type="submit" disabled={!picked.obreb || !nr.trim() || searching}>{searching ? 'Szukam…' : 'Znajdź'}</button>
		</form>
	</div>
	{#if message}<p class="msg" role="status">{message}</p>{/if}
</details>

<style>
	.filter {
		margin-top: -4px;
		font-size: 13px;
	}
	summary {
		cursor: pointer;
		color: var(--ink-2);
		padding: 2px 0;
	}
	summary:hover {
		color: var(--ink);
	}
	.grid {
		display: grid;
		gap: 8px;
		margin-top: 10px;
	}
	label {
		display: grid;
		grid-template-columns: 92px 1fr;
		align-items: center;
		gap: 8px;
	}
	label span {
		color: var(--ink-3);
	}
	select,
	input {
		width: 100%;
		min-width: 0;
		height: 34px;
		padding: 0 8px;
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		color: var(--ink);
		font: inherit;
	}
	select:disabled,
	input:disabled {
		opacity: 0.55;
	}
	.nr {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 8px;
	}
	.nr button {
		height: 34px;
		padding: 0 14px;
		border: 0;
		border-radius: var(--radius-sm);
		background: var(--ink);
		color: var(--surface);
		font: inherit;
		font-weight: 600;
		cursor: pointer;
	}
	.nr button:disabled {
		opacity: 0.4;
		cursor: default;
	}
	.msg {
		margin: 8px 0 0;
		color: var(--ink-3);
	}
</style>
