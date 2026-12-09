// Zapytania do usług GUGiK z przeglądarki.
// Część usług (EGiB, PRG, BDOT10k INSPIRE, NMT) nie wysyła nagłówka CORS – takie zapytania idą
// przez proxy, które tylko przekazuje odpowiedź i dodaje CORS:
//  - lokalnie: serwer deweloperski Vite (vite.config.ts → server.proxy),
//  - na GitHub Pages: Cloudflare Worker (folder proxy/), adres w VITE_PROXY_URL (wstawiany przy budowaniu).
// Ścieżka proxy: {PROXY}/{alias}/{ścieżka i zapytanie usługi}.

/** Hosty bez CORS → alias w proxy */
export const PROXIED_HOSTS: Record<string, string> = {
	'mapy.geoportal.gov.pl': 'mapy',
	'integracja.gugik.gov.pl': 'integracja'
};

/** Adres proxy: z konfiguracji (Cloudflare Worker) albo lokalny serwer deweloperski */
export function proxyBase(): string {
	return ((import.meta.env.VITE_PROXY_URL as string | undefined) || '/proxy').replace(/\/$/, '');
}

/** Adres zapytania – przez proxy dla hostów bez CORS, bez zmian dla pozostałych */
export function viaProxy(url: string, base = proxyBase()): string {
	const u = new URL(url);
	const alias = PROXIED_HOSTS[u.hostname];
	if (!alias) return url;
	// Wersja statyczna (GitHub Pages) nie ma lokalnego proxy – potrzebny jest adres pośrednika
	if (import.meta.env.PROD && !import.meta.env.VITE_PROXY_URL)
		throw new Error('nie skonfigurowano pośrednika dla usług GUGiK (VITE_PROXY_URL) – eksport tych danych jest niedostępny');
	return `${base}/${alias}${u.pathname}${u.search}`;
}

export async function getText(url: string, timeoutMs = 90_000): Promise<string> {
	const res = await fetch(viaProxy(url), { signal: AbortSignal.timeout(timeoutMs) });
	if (!res.ok) throw new Error(`HTTP ${res.status}`);
	return res.text();
}
