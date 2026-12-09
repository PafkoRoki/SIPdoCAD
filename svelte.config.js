import adapter from '@sveltejs/adapter-static';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

// GitHub Pages (strona projektu) serwuje aplikację pod /<repozytorium>; lokalnie – bez prefiksu
const base = process.env.BASE_PATH ?? '';

/** @type {import('@sveltejs/kit').Config} */
export default {
	preprocess: vitePreprocess(),
	kit: {
		// Strona w pełni statyczna: wszystkie podstrony prerenderowane (SEO), dane pobiera przeglądarka
		adapter: adapter({ fallback: '404.html' }),
		paths: { base, relative: false }
	}
};
