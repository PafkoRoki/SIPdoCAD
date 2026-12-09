# SIP do CAD

Działki, budynki, adresy, ulice, obręby, pokrycie terenu, warstwice i model terenu 3D z usług
**Głównego Urzędu Geodezji i Kartografii** oraz formy ochrony przyrody z **GDOŚ**
prosto do pliku **DXF** – w układzie PL-2000 lub PL-1992.

## Co potrafi

- **Start** w centrum Warszawy, od razu z widocznymi działkami
- **Mapa** z jasnym podkładem (wyciszone kafle OSM, domyślnie), OpenStreetMap i podkładami GUGiK w natywnym układzie PL-1992 (kafle WMTS):
  ortofotomapa, mapa BDOT10k, mapa topograficzna, rzeźba terenu (cieniowanie NMT)
- **Podgląd** ewidencji (działki z numerami, budynki), uzbrojenia terenu (KIUT) i planów miejscowych (KIMPZP)
- **Wyszukiwanie** adresów i miejscowości (UUG) oraz działek po obrębie i numerze lub identyfikatorze TERYT (ULDK)
- **Obszar eksportu**: bieżący widok mapy albo wybrana działka z otoczeniem (0–500 m), maks. 3 × 3 km
- **Eksport DXF** (AutoCAD 2007, UTF-8):

| Warstwa DXF | Źródło | Zawartość |
|---|---|---|
| `EGIB_DZIALKI`, `EGIB_DZIALKI_NUMERY` | EGiB (WFS) | granice i numery działek |
| `EGIB_BUDYNKI`, `…_WYPELNIENIE`, `…_OPIS` | EGiB (WFS) | obrysy, wypełnienie, opis „funkcja + kondygnacje” (np. m5) |
| `BUDYNKI_3D` | EGiB | bryły 3D z liczby kondygnacji (3DFACE) |
| `PRG_ADRESY` | PRG (WFS) | punkty adresowe z numerem porządkowym |
| `PRG_ULICE`, `PRG_ULICE_NAZWY` | PRG (WFS) | osie ulic z nazwą wzdłuż osi, przycięte do ramki |
| `PRG_OBREBY`, `PRG_GMINY` (+ `_NAZWY`) | PRG (WFS) | granice obrębów ewidencyjnych i gmin z nazwami |
| `BDOT_ZABUDOWA`, `BDOT_KOMUNIKACJA`, `BDOT_PLACE`, `BDOT_ZIELEN`, `BDOT_LASY`, `BDOT_WODY`, … (+ `_WYPELNIENIE`) | BDOT10k (INSPIRE, 2020) | pokrycie terenu przycięte do ramki; wypełnienia zieleni, lasów i wód |
| `GDOS_REZERWAT`, `GDOS_NATURA2000`, `GDOS_OCHK`, `GDOS_PARK_*`, `GDOS_POMNIKI_PRZYRODY`, `GDOS_OPIS`, … | GDOŚ (WFS) | formy ochrony przyrody z nazwami, pomniki przyrody z gatunkiem |
| `NMT_TEREN_3D` | NMT (WCS) | siatka terenu 3D (3DFACE, rzędne PL-EVRF2007-NH); bryły budynków stają na terenie |
| `NMT_WARSTWICE`, `…_ZASADNICZE`, `…_OPIS` | NMT (WCS, siatka 1 m) | warstwice z rzędną (elevation polilinii), co piąta opisana |
| `RAMKA_OBSZARU`, `INFO` | – | ramka zaznaczenia, metryka (źródła, układ, data) |

Współrzędne **globalne** (AutoCAD, GIS) albo **lokalne** od punktu bazowego zaokrąglonego do 100 m (Revit, SketchUp).

**Arkusz wydruku** (tryb obszaru „Arkusz”): format A4 lub A3, pionowo lub poziomo, skala 1:250–1:2000.
Obszar na mapie ma rozmiar pola rysunku w terenie (np. A3 poziomo w 1:500 = 200 × 131,5 m), a w DXF powstaje
krawędź papieru (`ARKUSZ_FORMAT`), ramka i pas opisu ze skalą i metryką (`ARKUSZ_RAMKA`, `ARKUSZ_OPIS`);
wszystkie dane są przycinane do pola rysunku.

**Strzałka północy** – blok `POLNOC` (18 mm na wydruku) w prawym górnym rogu, obrócony o zbieżność południków,
czyli wskazujący północ geograficzną, a nie północ siatki PL-2000 / PL-1992. Wszystkie opisy – czcionka ISOCPEUR.

> Pliki mają charakter poglądowy i nie zastępują mapy do celów projektowych.

**Strona:** https://pafkoroki.github.io/sip-do-cad/

## Uruchomienie lokalne

```bash
pnpm install
pnpm dev        # http://localhost:5173 – serwer deweloperski z lokalnym proxy dla usług GUGiK
pnpm test       # testy jednostkowe
pnpm check      # sprawdzenie typów
```

## Architektura

Aplikacja jest **w pełni statyczna** – hosting na GitHub Pages, bez serwera aplikacji.
Wyszukiwanie, pobieranie danych, warstwice i zapis DXF działają w przeglądarce (Web Worker).

- **SvelteKit** (adapter-static, wszystkie strony prerenderowane) + **Leaflet** – mapa w dwóch układach:
  EPSG:3857 (kafle OSM) albo EPSG:2180 (kafle WMTS GUGiK; układ zdefiniowany przez proj4 i siatkę z GetCapabilities –
  poziomy nie są potęgami dwójki). Nakładki WMS 1.1.1 działają w obu układach.
- `src/lib/gugik/` – pobieranie z WFS / WCS (`collect.ts`), wyszukiwarka (`search.ts`), parser GML, układy (proj4),
  warstwice (marching squares), arkusz, zapis DXF (`dxf.ts`), Web Worker eksportu (`export.worker.ts`)
- `proxy/` – pośrednik CORS (Cloudflare Worker)

### Pośrednik CORS (`proxy/`)

Usługi EGiB, PRG, BDOT10k (INSPIRE) i NMT nie wysyłają nagłówka CORS, więc przeglądarka nie może ich odpytać
bezpośrednio. Pośrednik w Cloudflare Workers przekazuje **tylko** zapytania GET do `mapy.geoportal.gov.pl/wss/…`
i `integracja.gugik.gov.pl/cgi-bin/…`, dodaje CORS dla tej strony i nic nie zapisuje. Darmowy plan Cloudflare wystarcza.
ULDK, UUG (wyszukiwarka) i GDOŚ mają CORS – przeglądarka łączy się z nimi bezpośrednio.

Lokalnie tę rolę pełni serwer deweloperski Vite (`vite.config.ts` → `server.proxy`).

## Wdrożenie

1. **Pośrednik** (jednorazowo, wymaga konta Cloudflare):
   ```bash
   cd proxy
   npx wrangler login
   npx wrangler deploy        # wypisze adres, np. https://sip-do-cad-proxy.<konto>.workers.dev
   ```
2. **Adres pośrednika w repozytorium** – zmienna `PROXY_URL` (Settings → Secrets and variables → Actions → Variables)
   albo: `gh variable set PROXY_URL --body "https://sip-do-cad-proxy.<konto>.workers.dev"`
3. **Strona** – każdy push do `main` uruchamia workflow `.github/workflows/deploy.yml`
   (testy → build statyczny z `BASE_PATH=/sip-do-cad` → GitHub Pages).

Przed publicznym udostępnieniem uzupełnij dane operatora w `src/lib/site.ts`
(strona „Informacje prawne i prywatność” – wymóg RODO). Przy własnej domenie zmień też `SITE.url`
i listę `ALLOWED_ORIGINS` w `proxy/worker.js`.

## SEO

- prerenderowane strony z tytułem, opisem, adresem kanonicznym i Open Graph (`src/lib/components/Seo.svelte`),
- dane strukturalne schema.org: `WebApplication` (wszystkie strony) i `FAQPage` (`/o-narzedziu`),
- `sitemap.xml` i `robots.txt` generowane przy budowaniu,
- po wdrożeniu: dodaj stronę w Google Search Console i zgłoś `https://pafkoroki.github.io/sip-do-cad/sitemap.xml`
  (`robots.txt` strony projektu na github.io nie jest czytany przez wyszukiwarki – działa dopiero przy własnej domenie).

> Podkłady „Jasny” i „OpenStreetMap” korzystają z publicznego serwera tile.openstreetmap.org. Przy dużym ruchu jego zasady
> (https://operations.osmfoundation.org/policies/tiles/) wymagają przejścia na własny serwer kafli lub komercyjnego dostawcę.
