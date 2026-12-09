<script lang="ts">
	import { base } from '$app/paths';
	import Seo from '$lib/components/Seo.svelte';
	import { SITE, operatorConfigured } from '$lib/site';
	const op = SITE.operator;
	const todo = '[uzupełnij w src/lib/site.ts]';
</script>

<Seo
	title="Informacje prawne i prywatność – {SITE.name}"
	description="Operator strony, źródła danych (GUGiK, GDOŚ, OpenStreetMap) i polityka prywatności {SITE.name}."
	path="/informacje-prawne"
	noindex
/>

<article>
	<a class="back" href="{base}/">← Wróć do mapy</a>

	{#if !operatorConfigured}
		<p class="todo">
			Dane operatora strony nie zostały uzupełnione (<code>src/lib/site.ts</code>). Uzupełnij je przed
			publicznym udostępnieniem strony.
		</p>
	{/if}

	<h1>Informacje prawne i polityka prywatności</h1>

	<h2>Operator strony i administrator danych</h2>
	<p>{op.name || todo}<br />{#if op.address}{op.address}<br />{/if}E-mail: {op.email || todo}</p>

	<h2>Źródła danych</h2>
	<p>
		Dane eksportowane do plików CAD pochodzą z usług Głównego Urzędu Geodezji i Kartografii (GUGiK) oraz
		Generalnej Dyrekcji Ochrony Środowiska (GDOŚ):
	</p>
	<ul>
		<li><strong>Działki i budynki</strong> – Krajowa Integracja Ewidencji Gruntów (usługi WMS i WFS EGiB),</li>
		<li>
			<strong>Punkty adresowe, osie ulic, granice obrębów i gmin</strong> – Państwowy Rejestr Granic (Krajowa
			Integracja Numeracji Adresowej, usługa granic administracyjnych),
		</li>
		<li><strong>Pokrycie terenu</strong> – BDOT10k udostępniany w usłudze INSPIRE (stan na 2020 r.),</li>
		<li>
			<strong>Formy ochrony przyrody</strong> – Centralny Rejestr Form Ochrony Przyrody GDOŚ (usługa WFS
			sdi.gdos.gov.pl),
		</li>
		<li>
			<strong>Warstwice i model terenu 3D</strong> – obliczane z numerycznego modelu terenu (NMT, siatka 1 m,
			PL-EVRF2007-NH),
		</li>
		<li>
			<strong>Podkłady i podglądy</strong> – ortofotomapa, mapa topograficzna, mapa i pokrycie terenu BDOT10k, cieniowanie NMT, uzbrojenie terenu
			(KIUT) i plany miejscowe (KIMPZP),
		</li>
		<li><strong>Wyszukiwarka</strong> – usługi ULDK (działki) i UUG (adresy, miejscowości).</li>
	</ul>
	<p>
		Domyślny podkład mapy to wyciszona (jasna) wersja <strong>OpenStreetMap</strong> (© współtwórcy OpenStreetMap,
		licencja ODbL). Podkłady służą tylko do orientacji na mapie i nie trafiają do eksportowanych plików.
	</p>
	<p>
		Zakres danych zależy od powiatu – nie wszystkie powiaty udostępniają budynki lub są podłączone do usług
		zbiorczych.
	</p>

	<h2>Zastrzeżenie</h2>
	<p>
		Pliki generowane przez {SITE.name} mają charakter <strong>poglądowy</strong>. Nie zastępują mapy do celów
		projektowych ani innych urzędowych opracowań geodezyjnych. Operator nie odpowiada za kompletność i aktualność
		danych pobieranych z usług zewnętrznych.
	</p>

	<h2>Jakie dane przetwarzamy</h2>
	<ul>
		<li><strong>Brak kont, analityki, reklam i plików cookie.</strong></li>
		<li>
			<strong>Brak serwera aplikacji.</strong> Strona jest statyczna (hosting: GitHub Pages,
			<a href="https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement"
				>polityka prywatności GitHub</a
			>). Wyszukiwanie, pobieranie danych i tworzenie pliku DXF odbywają się w Twojej przeglądarce.
		</li>
		<li>
			<strong>Usługi danych</strong> – przeglądarka łączy się bezpośrednio z serwerami OpenStreetMap
			(tile.openstreetmap.org,
			<a href="https://osmfoundation.org/wiki/Privacy_Policy">polityka prywatności</a>), GUGiK
			(mapy.geoportal.gov.pl, integracja.gugik.gov.pl, uldk.gugik.gov.pl, services.gugik.gov.pl) i GDOŚ
			(sdi.gdos.gov.pl), które otrzymują adres IP użytkownika oraz treść zapytania (zakres obszaru, wyszukiwany
			adres lub działkę).
		</li>
		<li>
			<strong>Pośrednik (proxy)</strong> – część usług GUGiK nie pozwala na bezpośrednie zapytania z przeglądarki,
			dlatego przechodzą one przez pośrednika w Cloudflare Workers (<a
				href="https://www.cloudflare.com/privacypolicy/">polityka prywatności Cloudflare</a
			>). Pośrednik jedynie przekazuje odpowiedzi usług GUGiK i nie zapisuje zapytań.
		</li>
	</ul>

	<h2>Twoje prawa</h2>
	<p>
		Masz prawo dostępu do danych, ich sprostowania, usunięcia, ograniczenia przetwarzania i wniesienia sprzeciwu,
		a także prawo wniesienia skargi do Prezesa Urzędu Ochrony Danych Osobowych (uodo.gov.pl). Kontakt:
		{op.email || todo}.
	</p>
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
		font-size: 30px;
		font-weight: 800;
		letter-spacing: -0.01em;
	}
	h2 {
		margin: 28px 0 8px;
		padding-top: 18px;
		border-top: 1px solid var(--line);
		font-size: 18px;
	}
	ul {
		padding-left: 1.3rem;
	}
	li {
		margin: 4px 0;
	}
	.todo {
		padding: 10px 14px;
		border: 1px solid #e8c46a;
		border-radius: 8px;
		background: #fff8e1;
		color: #6b4e00;
		font-size: 14px;
	}
</style>
