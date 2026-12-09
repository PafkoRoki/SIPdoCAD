import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

// Lokalne proxy dla usług GUGiK bez CORS (na GitHub Pages tę rolę pełni Cloudflare Worker z folderu proxy/)
const proxy = (target: string, alias: string) => ({
	target,
	changeOrigin: true,
	rewrite: (path: string) => path.replace(new RegExp(`^/proxy/${alias}`), '')
});

export default defineConfig({
	plugins: [sveltekit()],
	server: {
		proxy: {
			'/proxy/mapy': proxy('https://mapy.geoportal.gov.pl', 'mapy'),
			'/proxy/integracja': proxy('https://integracja.gugik.gov.pl', 'integracja')
		}
	},
	preview: {
		proxy: {
			'/proxy/mapy': proxy('https://mapy.geoportal.gov.pl', 'mapy'),
			'/proxy/integracja': proxy('https://integracja.gugik.gov.pl', 'integracja')
		}
	},
	worker: { format: 'es' },
	test: { include: ['src/**/*.test.ts'], environment: 'node' }
});
