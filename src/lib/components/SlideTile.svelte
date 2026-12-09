<script lang="ts">
	import OutputStage from '#lib/components/OutputStage.svelte';
	import SlideOutputContent from '#lib/components/SlideOutputContent.svelte';
	import type { Slide } from '#lib/types.ts';

	interface Props {
		slide: Slide;
		index: number;
		isSelected?: boolean;
		isLive?: boolean;
		onclick?: () => void;
	}

	let { slide, index, isSelected = false, isLive = false, onclick }: Props = $props();

	const borderColor = $derived(
		isLive
			? 'border-live border-2 bg-live-soft/35'
			: isSelected
				? 'border-primary border-2 bg-primary-soft/35'
				: 'border-border bg-surface-raised hover:border-ink-muted'
	);
</script>

<button
	class="block w-full cursor-pointer rounded-md border p-2 text-left shadow-(--surface-highlight) transition-colors {borderColor}"
	{onclick}
	type="button"
>
	<div class="mb-1.5 flex items-center justify-between gap-1">
		<span class="text-label font-semibold text-ink-muted tabular-nums">{index + 1}</span>
		{#if slide.sectionLabel}
			<span class="max-w-18 truncate text-xs font-medium text-ink-muted">{slide.sectionLabel}</span>
		{/if}
		{#if isLive}
			<span class="inline-flex items-center gap-1 text-xs font-bold text-live">
				<span class="ds-live-dot" aria-hidden="true"></span>
				<span>Live</span>
			</span>
		{/if}
	</div>
	<div class="ds-preview-frame" style="aspect-ratio: 16/9; min-height: 40px;">
		<OutputStage>
			<SlideOutputContent {slide} />
		</OutputStage>
	</div>
</button>
