<script lang="ts">
	import { defaultTextSlideFontSize, standardSlideSizePresets } from '#lib/utils/slide-text.ts';

	let {
		value,
		fallback = defaultTextSlideFontSize,
		presets = standardSlideSizePresets,
		onchange
	}: {
		value: string | null | undefined;
		fallback?: string;
		presets?: readonly { label: string; value: string }[];
		onchange: (size: string) => void;
	} = $props();

	const sizeId = $props.id();
	const selectedSize = $derived(value?.trim() || fallback);
	const storedSize = $derived(selectedSize.match(/^(\d*\.?\d+)(rem|px)$/i));
	const unit = $derived(storedSize?.[2].toLowerCase() === 'px' ? 'px' : 'rem');
	const amount = $derived(Number.parseFloat(storedSize?.[1] ?? fallback));
	const scale = $derived(
		unit === 'px' ? { min: 16, max: 128, step: 2 } : { min: 1, max: 8, step: 0.125 }
	);
	const presetSelected = $derived(presets.some((preset) => preset.value === selectedSize));

	function updateSize(nextAmount: number) {
		const value = Number(Math.min(scale.max, Math.max(scale.min, nextAmount)).toFixed(3));
		onchange(`${value}${unit}`);
		return value;
	}

	function commitCustomSize(event: Event & { currentTarget: HTMLInputElement }) {
		const input = event.currentTarget;
		input.value = String(
			Number.isFinite(input.valueAsNumber) ? updateSize(input.valueAsNumber) : amount
		);
	}
</script>

<fieldset class="grid min-w-0 gap-2">
	<legend class="sr-only">Text size</legend>
	<label class="ds-field">
		<span>Size preset</span>
		<select value={selectedSize} onchange={(event) => onchange(event.currentTarget.value)}>
			{#if !presetSelected}
				<option value={selectedSize}>Custom ({selectedSize})</option>
			{/if}
			{#each presets as preset (preset.value)}
				<option value={preset.value}>{preset.label}</option>
			{/each}
		</select>
	</label>
	<div class="ds-field">
		<label for={sizeId}>Font size ({unit})</label>
		<div class="grid grid-cols-[40px_minmax(0,1fr)_40px] gap-1.5">
			<button
				type="button"
				class="ds-btn-neutral px-0!"
				aria-label="Decrease font size"
				disabled={amount <= scale.min}
				onclick={() => updateSize(amount - scale.step)}
			>
				−
			</button>
			<input
				id={sizeId}
				type="number"
				step="any"
				min={Math.min(amount, scale.min)}
				max={Math.max(amount, scale.max)}
				value={amount}
				onchange={commitCustomSize}
			/>
			<button
				type="button"
				class="ds-btn-neutral px-0!"
				aria-label="Increase font size"
				disabled={amount >= scale.max}
				onclick={() => updateSize(amount + scale.step)}
			>
				+
			</button>
		</div>
	</div>
</fieldset>
