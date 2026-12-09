<script lang="ts">
	// Metadane strony dla wyszukiwarek i podglądu linków (Open Graph) – zawsze z pełnym publicznym adresem
	import { SITE } from '$lib/site';

	interface Props {
		title: string;
		description: string;
		/** ścieżka strony bez prefiksu GitHub Pages, np. '/' albo '/o-narzedziu' */
		path: string;
		noindex?: boolean;
	}
	let { title, description, path, noindex = false }: Props = $props();
	const url = $derived(`${SITE.url}${path === '/' ? '/' : path}`);
</script>

<svelte:head>
	<title>{title}</title>
	<meta name="description" content={description} />
	{#if noindex}<meta name="robots" content="noindex, follow" />{/if}
	<link rel="canonical" href={url} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content={SITE.name} />
	<meta property="og:title" content={title} />
	<meta property="og:description" content={description} />
	<meta property="og:url" content={url} />
	<meta property="og:image" content="{SITE.url}/og-image.jpg" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:locale" content="pl_PL" />
	<meta name="twitter:card" content="summary_large_image" />
</svelte:head>
