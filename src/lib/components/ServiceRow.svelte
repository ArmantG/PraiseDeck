<script lang="ts">
	import Icon, { type IconName } from '#lib/components/Icon.svelte';
	import type { ServiceItem } from '#lib/types.ts';

	interface Props {
		item: ServiceItem;
		isSelected?: boolean;
		isLive?: boolean;
		isMissing?: boolean;
		index?: number;
		onclick?: () => void;
	}

	let {
		item,
		isSelected = false,
		isLive = false,
		isMissing = false,
		index,
		onclick
	}: Props = $props();

	const typeLabels: Record<string, string> = {
		song: 'Song',
		bible: 'Bible',
		slide_group: 'Slides',
		image: 'Image',
		video: 'Video',
		audio: 'Audio'
	};

	const typeIcons: Record<string, IconName> = {
		song: 'music',
		bible: 'book-open',
		slide_group: 'layers',
		image: 'image',
		video: 'film',
		audio: 'volume'
	};

	const classForSelected = $derived(isSelected ? 'is-selected' : '');
	const classForLive = $derived(isLive ? 'is-live' : '');
	const title = $derived(item.snapshot_title || item.song?.title || 'Untitled');
</script>

<button
	class="ds-service-row {classForSelected} {classForLive} w-full text-left"
	{onclick}
	type="button"
>
	<div class="flex min-w-0 items-center gap-2.5">
		{#if index !== undefined}
			<span
				class="grid h-6 w-6 shrink-0 place-items-center rounded-xs bg-bg text-xs font-semibold text-ink-muted tabular-nums"
			>
				{index + 1}
			</span>
		{/if}
		<div class="min-w-0">
			<strong class="truncate">{title}</strong>
			<span class="ds-row-meta">
				<Icon name={typeIcons[item.item_type] ?? 'layers'} size={12} />
				<span>{typeLabels[item.item_type] ?? item.item_type}</span>
			</span>
		</div>
	</div>
	{#if isLive}
		<span class="ds-row-state is-live inline-flex items-center gap-1.5">
			<span class="ds-live-dot is-pulsing" aria-hidden="true"></span>
			<span>Live</span>
		</span>
	{:else if isMissing}
		<span class="ds-row-state is-missing">Missing</span>
	{:else if isSelected}
		<span class="ds-row-state is-selected">Selected</span>
	{/if}
</button>
