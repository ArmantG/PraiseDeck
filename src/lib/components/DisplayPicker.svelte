<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { DisplayInfo } from '#lib/types.ts';

	interface Props {
		displays?: DisplayInfo[];
		selectedId?: number | null;
		actualId?: number | null;
		onSelect?: (id: number) => void;
	}

	let { displays = [], selectedId = null, actualId = null, onSelect }: Props = $props();
</script>

<div class="ds-display-picker">
	{#each displays as display (display.id)}
		<label class={selectedId === display.id ? 'is-selected' : ''}>
			<input
				type="radio"
				name="display"
				checked={selectedId === display.id}
				onchange={() => onSelect?.(display.id)}
			/>
			<span class="grid h-8 w-8 shrink-0 place-items-center rounded-sm bg-surface text-ink-muted">
				<Icon name="monitor" size={16} />
			</span>
			<span class="min-w-0 flex-1">
				<strong class="truncate">{display.label}</strong>
				<small>
					{display.isPrimary ? 'Primary' : 'External'} · {display.bounds.width} × {display.bounds
						.height}
					{#if display.scaleFactor && display.scaleFactor !== 1}
						· {display.scaleFactor}×
					{/if}
				</small>
			</span>
			{#if actualId === display.id}
				<span class="ds-pill tone-live">
					<span class="ds-live-dot is-pulsing" aria-hidden="true"></span>
					<span>Active window</span>
				</span>
			{:else if selectedId === display.id}
				<span class="ds-pill tone-primary">Selected</span>
			{/if}
		</label>
	{:else}
		<p class="p-3 text-body text-ink-muted">No displays detected.</p>
	{/each}
</div>
