// Pośrednik CORS dla usług GUGiK bez nagłówka Access-Control-Allow-Origin (EGiB, PRG, BDOT10k INSPIRE, NMT).
// Przekazuje WYŁĄCZNIE zapytania GET do dwóch hostów GUGiK i ich ścieżek usług; niczego nie zapisuje.
// Adres: https://<worker>/<alias>/<ścieżka usługi>?<zapytanie>

const TARGETS = {
	mapy: { origin: 'https://mapy.geoportal.gov.pl', paths: ['/wss/'] },
	integracja: { origin: 'https://integracja.gugik.gov.pl', paths: ['/cgi-bin/'] }
};

// Strony, które mogą korzystać z pośrednika
const ALLOWED_ORIGINS = ['https://pafkoroki.github.io', 'http://localhost:5180', 'http://localhost:4173'];

function cors(origin) {
	return {
		'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
		'Access-Control-Allow-Methods': 'GET, OPTIONS',
		'Access-Control-Max-Age': '86400',
		Vary: 'Origin'
	};
}

export default {
	async fetch(request) {
		const origin = request.headers.get('Origin') || '';
		if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
		if (request.method !== 'GET') return new Response('Tylko GET', { status: 405, headers: cors(origin) });
		if (origin && !ALLOWED_ORIGINS.includes(origin)) return new Response('Niedozwolone źródło', { status: 403 });

		const url = new URL(request.url);
		const [, alias, ...rest] = url.pathname.split('/');
		const target = TARGETS[alias];
		const path = '/' + rest.join('/');
		if (!target || !target.paths.some((p) => path.startsWith(p))) {
			return new Response('Nieznana usługa', { status: 404, headers: cors(origin) });
		}

		const upstream = await fetch(target.origin + path + url.search, {
			headers: { 'User-Agent': 'sip-do-cad-proxy (+https://github.com/PafkoRoki/sip-do-cad)' },
			// dane GUGiK zmieniają się rzadko – odpowiedzi trzymane w pamięci podręcznej Cloudflare przez dobę
			cf: { cacheTtl: 86400, cacheEverything: true }
		});
		const headers = new Headers(upstream.headers);
		for (const [k, v] of Object.entries(cors(origin))) headers.set(k, v);
		headers.delete('Set-Cookie');
		return new Response(upstream.body, { status: upstream.status, headers });
	}
};
