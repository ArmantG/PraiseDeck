<script lang="ts">
	import { SegmentedControl, SegmentedControlItem } from '@ui-sdk/svelte/segmented-control';
	import type { Theme } from '#lib/types.ts';

	type Alignment = NonNullable<Theme['text_align']>;
	const alignments = [
		{ label: 'Left', value: 'left' },
		{ label: 'Center', value: 'center' },
		{ label: 'Right', value: 'right' }
	] as const;

	interface Props {
		value: Alignment | null;
		onchange: (alignment: Alignment) => void;
	}

	let { value, onchange }: Props = $props();
	const labelId = $props.id();
</script>

<div class="min-w-0">
	<p id={labelId} class="mb-1.5 text-label font-semibold text-ink">Text alignment</p>
	<SegmentedControl
		aria-labelledby={labelId}
		class="grid grid-cols-3 gap-1.5"
		value={value ?? 'center'}
		onValueChange={(alignment) => {
			const option = alignments.find((option) => option.value === alignment);
			if (option) onchange(option.value);
		}}
	>
		{#each alignments as option (option.value)}
			<SegmentedControlItem
				value={option.value}
				class="min-h-10 min-w-0 rounded-md border border-control-border bg-surface-raised px-1 text-label text-ink transition-colors data-checked:border-primary data-checked:bg-primary-soft data-checked:text-primary data-unchecked:hover:bg-surface-muted"
			>
				{option.label}
			</SegmentedControlItem>
		{/each}
	</SegmentedControl>
</div>
