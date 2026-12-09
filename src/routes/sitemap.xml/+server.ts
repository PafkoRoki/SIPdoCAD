// Mapa strony – generowana przy budowaniu (prerender)
import { SITE } from '$lib/site';

export const prerender = true;

const PAGES = ['/', '/o-narzedziu'];

export function GET() {
	const today = new Date().toISOString().slice(0, 10);
	const urls = PAGES.map(
		(p) => `  <url><loc>${SITE.url}${p}</loc><lastmod>${today}</lastmod><priority>${p === '/' ? '1.0' : '0.7'}</priority></url>`
	).join('\n');
	return new Response(
		`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
		{ headers: { 'Content-Type': 'application/xml' } }
	);
}
