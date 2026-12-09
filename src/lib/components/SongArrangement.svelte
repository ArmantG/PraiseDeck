<script lang="ts">
	import Button from '#lib/components/Button.svelte';

	let {
		labels,
		arrangement,
		disabled = false,
		onchange
	}: {
		labels: string[];
		arrangement: number[] | null;
		disabled?: boolean;
		onchange: (next: number[] | null) => void | Promise<void>;
	} = $props();

	const order = $derived(
		(arrangement ?? labels.map((_, i) => i)).filter((i) => i >= 0 && i < labels.length)
	);
	const isCustom = $derived(arrangement !== null);

	function commit(next: number[]) {
		const natural = next.length === labels.length && next.every((n, i) => n === i);
		void onchange(natural || next.length === 0 ? null : next);
	}

	function move(position: number, delta: -1 | 1) {
		const target = position + delta;
		if (target < 0 || target >= order.length) return;
		const next = [...order];
		[next[position], next[target]] = [next[target], next[position]];
		commit(next);
	}

	function remove(position: number) {
		if (order.length <= 1) return;
		commit(order.filter((_, i) => i !== position));
	}

	function add(index: number) {
		commit([...order, index]);
	}
</script>

<details class="ds-card p-3">
	<summary class="cursor-pointer text-label font-semibold text-ink">
		Song order for this service{isCustom ? ' (customised)' : ''}
	</summary>
	<div class="mt-3 flex flex-col gap-3">
		<ol class="flex flex-col gap-1.5" aria-label="Sections in service order">
			{#each order as sectionIndex, position (position)}
				<li class="flex flex-wrap items-center gap-2">
					<span class="min-w-24 flex-1 text-body text-ink">
						{position + 1}. {labels[sectionIndex]}
					</span>
					<Button
						size="sm"
						variant="neutral"
						onclick={() => move(position, -1)}
						disabled={disabled || position === 0}
					>
						Move up
					</Button>
					<Button
						size="sm"
						variant="neutral"
						onclick={() => move(position, 1)}
						disabled={disabled || position === order.length - 1}
					>
						Move down
					</Button>
					<Button
						size="sm"
						variant="neutral"
						onclick={() => remove(position)}
						disabled={disabled || order.length <= 1}
					>
						Remove
					</Button>
				</li>
			{/each}
		</ol>
		<div class="flex flex-wrap items-center gap-2">
			<span class="text-label text-ink-muted">Add to end:</span>
			{#each labels as label, i (i)}
				<Button size="sm" variant="neutral" onclick={() => add(i)} {disabled}>{label}</Button>
			{/each}
			{#if isCustom}
				<Button size="sm" variant="neutral" onclick={() => void onchange(null)} {disabled}>
					Reset to song order
				</Button>
			{/if}
		</div>
		{#if disabled}
			<p class="text-label text-ink-muted">Take this song off live to change its order.</p>
		{/if}
	</div>
</details>
