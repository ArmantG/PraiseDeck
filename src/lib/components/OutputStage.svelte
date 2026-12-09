<script lang="ts">
	import type { Snippet } from 'svelte';

	const OUTPUT_BASE_WIDTH = 1280;
	const OUTPUT_BASE_HEIGHT = 720;

	let { children }: { children: Snippet } = $props();

	let frameWidth = $state(0);
	let frameHeight = $state(0);

	const stageScale = $derived.by(() => {
		if (frameWidth <= 0 || frameHeight <= 0) return 1;
		return Math.min(frameWidth / OUTPUT_BASE_WIDTH, frameHeight / OUTPUT_BASE_HEIGHT);
	});
	const stageOffsetX = $derived((frameWidth - OUTPUT_BASE_WIDTH * stageScale) / 2);
	const stageOffsetY = $derived((frameHeight - OUTPUT_BASE_HEIGHT * stageScale) / 2);
</script>

<div bind:clientWidth={frameWidth} bind:clientHeight={frameHeight} class="output-stage-viewport">
	<div
		class="output-stage"
		style="width: {OUTPUT_BASE_WIDTH}px; height: {OUTPUT_BASE_HEIGHT}px; transform: translate({stageOffsetX}px, {stageOffsetY}px) scale({stageScale});"
	>
		{@render children()}
	</div>
</div>

<style>
	.output-stage-viewport {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		overflow: hidden;
		background: #000;
	}

	.output-stage {
		position: absolute;
		top: 0;
		left: 0;
		overflow: hidden;
		background: #000;
		container-type: size;
		transform-origin: top left;
	}
</style>
