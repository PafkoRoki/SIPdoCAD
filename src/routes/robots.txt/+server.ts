// robots.txt – generowany przy budowaniu (prerender)
import { SITE } from '$lib/site';

export const prerender = true;

export function GET() {
	return new Response(`User-agent: *\nAllow: /\n\nSitemap: ${SITE.url}/sitemap.xml\n`, {
		headers: { 'Content-Type': 'text/plain' }
	});
}
