<script lang="ts">
	import '../app.css';
	import { SITE } from '$lib/site';

	let { children } = $props();

	// Dane strukturalne (schema.org) – opis aplikacji dla wyszukiwarek
	const jsonLd = JSON.stringify({
		'@context': 'https://schema.org',
		'@type': 'WebApplication',
		name: SITE.name,
		url: `${SITE.url}/`,
		description: SITE.tagline,
		applicationCategory: 'DesignApplication',
		operatingSystem: 'Przeglądarka internetowa',
		inLanguage: 'pl-PL',
		isAccessibleForFree: true,
		offers: { '@type': 'Offer', price: '0', priceCurrency: 'PLN' },
		featureList: [
			'Działki i budynki z ewidencji GUGiK (EGiB) do DXF',
			'Układy współrzędnych PL-2000 i PL-1992',
			'Punkty adresowe, osie ulic, granice obrębów',
			'Pokrycie terenu BDOT10k i formy ochrony przyrody GDOŚ',
			'Warstwice i model terenu 3D z NMT',
			'Arkusz A0–A4 i B0–B4 w skali ze strzałką północy'
		]
	});
</script>

<svelte:head>
	<meta name="theme-color" content="#111111" />
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html `<script type="application/ld+json">${jsonLd}</script>`}
</svelte:head>

{@render children()}
