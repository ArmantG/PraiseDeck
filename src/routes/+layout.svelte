<script lang="ts">
	import '@fontsource-variable/inter';
	import '@fontsource-variable/source-sans-3';
	import '@fontsource-variable/eb-garamond';
	import '@fontsource-variable/cinzel';
	import '@fontsource-variable/cormorant-garamond';
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import { outputStore } from '#lib/output/state.svelte.ts';
	import { onMount } from 'svelte';

	let { children } = $props();

	onMount(() => {
		outputStore.init();
	});
</script>

<svelte:head><link rel="icon" href={favicon} /></svelte:head>

{@render children()}
