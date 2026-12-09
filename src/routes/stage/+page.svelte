<script lang="ts">
	import { onMount } from 'svelte';
	import type { LiveElectronAPI } from '#lib/electron.ts';
	import type { StagePayload, StageSlideText } from '#lib/types.ts';

	let payload = $state<StagePayload | null>(null);
	let now = $state(new Date());

	onMount(() => {
		const api = (window as unknown as { electronAPI?: LiveElectronAPI }).electronAPI;
		let receivedPush = false;
		const off = api?.stage.onUpdate((next) => {
			receivedPush = true;
			payload = next;
		});
		void api?.stage
			.getLast()
			.then((last) => {
				if (!receivedPush) payload = last;
			})
			.catch(() => {});
		const timer = setInterval(() => (now = new Date()), 1000);
		return () => {
			off?.();
			clearInterval(timer);
		};
	});

	const clock = $derived(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));

	function text(slide: StageSlideText | null | undefined) {
		return slide?.body || slide?.title || '';
	}
</script>

<svelte:head><title>Stage Display</title></svelte:head>

<main class="stage">
	<header>
		<span class="label">{payload?.serviceName || 'Stage display'}</span>
		<time datetime={now.toISOString()}>{clock}</time>
	</header>
	<section class="current" aria-live="polite" aria-label="Current slide">
		{#if payload?.current}
			{#if payload.current.sectionLabel}<p class="label">{payload.current.sectionLabel}</p>{/if}
			<p class="current-text">{text(payload.current)}</p>
			{#if payload.current.reference}<p class="label">{payload.current.reference}</p>{/if}
		{:else}
			<p class="idle">Nothing live</p>
		{/if}
	</section>
	<section class="next" aria-label="Next slide">
		<p class="label">Next</p>
		<p class="next-text">{payload?.next ? text(payload.next) : 'End of item'}</p>
	</section>
</main>

<style>
	:global(html, body) {
		margin: 0;
		background: #000;
	}
	.stage {
		display: grid;
		grid-template-rows: auto 1fr auto;
		gap: 1rem;
		height: 100vh;
		padding: 1.25rem 2rem;
		box-sizing: border-box;
		background: #000;
		color: #fff;
		font-family: system-ui, sans-serif;
	}
	header {
		display: flex;
		justify-content: space-between;
		font-size: 1.25rem;
		opacity: 0.8;
	}
	.label {
		margin: 0;
		font-size: 1rem;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: #8ab4ff;
	}
	.current {
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 0.75rem;
		min-height: 0;
	}
	.current-text {
		margin: 0;
		font-size: clamp(1.5rem, 5.2vmin, 3.75rem);
		line-height: 1.2;
		font-weight: 600;
		white-space: pre-line;
		overflow-y: auto;
	}
	.idle {
		margin: 0;
		font-size: 2rem;
		opacity: 0.5;
	}
	.next {
		border-top: 1px solid #333;
		padding-top: 0.75rem;
		opacity: 0.75;
	}
	.next-text {
		margin: 0.25rem 0 0;
		font-size: clamp(1.1rem, 3vmin, 2rem);
		white-space: pre-line;
		max-height: 25vh;
		overflow: hidden;
	}
</style>
