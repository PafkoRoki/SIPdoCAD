<script lang="ts">
	// Strona opisowa – treść dla użytkowników i wyszukiwarek (prerenderowana do HTML)
	import { base } from '$app/paths';
	import Seo from '$lib/components/Seo.svelte';
	import { SITE } from '$lib/site';

	const faq: [string, string][] = [
		[
			'Skąd pochodzą dane o działkach i budynkach?',
			'Z usług Krajowej Integracji Ewidencji Gruntów prowadzonej przez Główny Urząd Geodezji i Kartografii (GUGiK). Zakres danych zależy od powiatu – większość powiatów udostępnia działki i budynki.'
		],
		[
			'W jakim układzie współrzędnych jest plik DXF?',
			'W układzie PL-2000 (strefa 5–8 dobierana automatycznie) albo PL-1992. Można też wybrać współrzędne lokalne od punktu bazowego – wygodne przy wstawianiu do Revit lub SketchUp.'
		],
		[
			'Czy plik zastępuje mapę do celów projektowych?',
			'Nie. Pliki mają charakter poglądowy i służą do koncepcji, analiz i wizualizacji. Do projektu budowlanego potrzebna jest mapa do celów projektowych wykonana przez geodetę.'
		],
		[
			'Czy narzędzie jest płatne i czy trzeba się rejestrować?',
			'Nie. Narzędzie jest bezpłatne, działa w przeglądarce i nie wymaga konta.'
		],
		[
			'Jak dostać rysunek na arkuszu w skali?',
			'Wybierz obszar „Arkusz”, format (A0–A4 lub B0–B4), orientację i skalę. Plik DXF zawiera ramkę arkusza, pas opisu ze skalą i strzałkę północy wskazującą północ geograficzną.'
		]
	];

	const faqLd = JSON.stringify({
		'@context': 'https://schema.org',
		'@type': 'FAQPage',
		mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } }))
	});
</script>

<Seo
	title="O narzędziu – działki i mapa GUGiK do DXF dla architektów | {SITE.name}"
	description="Jak pobrać działki, budynki, ulice, pokrycie terenu i warstwice z GUGiK do pliku DXF w PL-2000. Źródła danych, warstwy CAD, arkusz w skali i najczęstsze pytania."
	path="/o-narzedziu"
/>
<svelte:head>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html `<script type="application/ld+json">${faqLd}</script>`}
</svelte:head>

<article>
	<a class="back" href="{base}/">← Przejdź do mapy</a>

	<h1>{SITE.name} – dane GUGiK prosto do CAD</h1>
	<p class="lead">
		{SITE.name} to bezpłatne narzędzie dla architektów, urbanistów i projektantów. Pozwala w kilka sekund pobrać
		działki z numerami, budynki, adresy, ulice, granice obrębów, pokrycie terenu, formy ochrony przyrody i
		warstwice dla wybranego miejsca w Polsce – jako plik <strong>DXF</strong> w układzie
		<strong>PL-2000</strong> lub <strong>PL-1992</strong>, gotowy do AutoCAD, Revit, ArchiCAD czy SketchUp.
	</p>

	<h2>Jak to działa</h2>
	<ol>
		<li>Wyszukaj adres, miejscowość albo działkę (obręb i numer lub identyfikator TERYT).</li>
		<li>
			Wybierz obszar: widok mapy, działkę z otoczeniem albo <strong>arkusz A0–A4 lub B0–B4</strong> w skali od 1:250 do
			1:2000.
		</li>
		<li>Zaznacz warstwy – podgląd każdej z nich od razu pojawia się na mapie.</li>
		<li>Kliknij „Pobierz DXF”. Dane są pobierane z usług publicznych i zapisywane w przeglądarce.</li>
	</ol>

	<h2>Co zawiera plik DXF</h2>
	<ul>
		<li><strong>Działki</strong> z numerami i <strong>budynki</strong> z opisem funkcji i liczby kondygnacji (np. m5) – EGiB,</li>
		<li><strong>punkty adresowe</strong>, <strong>osie ulic</strong> z nazwami i <strong>granice obrębów i gmin</strong> – PRG,</li>
		<li><strong>pokrycie terenu</strong>: zabudowa, drogi, place, zieleń, lasy, wody – BDOT10k,</li>
		<li><strong>formy ochrony przyrody</strong>: rezerwaty, Natura 2000, obszary chronionego krajobrazu, pomniki przyrody – GDOŚ,</li>
		<li><strong>warstwice</strong> z rzędną i <strong>model terenu 3D</strong> z numerycznego modelu terenu (NMT, siatka 1 m),</li>
		<li><strong>bryły 3D budynków</strong> osadzone na terenie,</li>
		<li><strong>ramkę arkusza</strong>, pas opisu ze skalą i <strong>strzałkę północy</strong>.</li>
	</ul>
	<p>
		Każdy rodzaj danych trafia na osobną warstwę CAD (np. <code>EGIB_DZIALKI</code>, <code>EGIB_BUDYNKI</code>,
		<code>NMT_WARSTWICE</code>), a wszystkie opisy są w czcionce ISOCPEUR.
	</p>

	<h2>Źródła danych</h2>
	<p>
		Dane pochodzą z usług Głównego Urzędu Geodezji i Kartografii (Krajowa Integracja Ewidencji Gruntów, Państwowy
		Rejestr Granic, BDOT10k, NMT, ortofotomapa) oraz Generalnej Dyrekcji Ochrony Środowiska. Podkład mapy:
		OpenStreetMap. Szczegóły: <a href="{base}/informacje-prawne">informacje prawne</a>.
	</p>

	<h2>Najczęstsze pytania</h2>
	{#each faq as [q, a] (q)}
		<h3>{q}</h3>
		<p>{a}</p>
	{/each}

	<p class="src">Kod źródłowy: <a href={SITE.repo}>{SITE.repo.replace('https://', '')}</a></p>
</article>

<style>
	article {
		max-width: 760px;
		margin: 0 auto;
		padding: 32px 20px 64px;
		line-height: 1.65;
	}
	.back {
		font-size: 14px;
		text-decoration: none;
	}
	h1 {
		margin: 18px 0 8px;
		font-size: 32px;
		font-weight: 800;
		letter-spacing: -0.01em;
		line-height: 1.2;
	}
	.lead {
		font-size: 17px;
		color: var(--ink-2);
	}
	h2 {
		margin: 32px 0 8px;
		padding-top: 18px;
		border-top: 1px solid var(--line);
		font-size: 20px;
	}
	h3 {
		margin: 18px 0 4px;
		font-size: 16px;
	}
	ul,
	ol {
		padding-left: 1.3rem;
	}
	li {
		margin: 4px 0;
	}
	code {
		font-family: var(--mono);
		font-size: 13px;
	}
	.src {
		margin-top: 32px;
		font-size: 14px;
		color: var(--ink-3);
	}
</style>
