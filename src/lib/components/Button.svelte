<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { ClassValue } from 'svelte/elements';

	type Variant = 'live' | 'primary' | 'neutral' | 'danger';
	type Size = 'sm' | 'md';

	interface Props {
		variant?: Variant;
		size?: Size;
		onclick?: (e: MouseEvent) => void;
		disabled?: boolean;
		pressed?: boolean;
		type?: 'button' | 'submit';
		class?: ClassValue;
		children?: Snippet;
		title?: string;
		ariaLabel?: string;
	}

	let {
		variant = 'neutral',
		size = 'md',
		onclick,
		disabled = false,
		pressed,
		type = 'button',
		class: className,
		children,
		title,
		ariaLabel
	}: Props = $props();

	const variantClass: Record<Variant, string> = {
		live: 'ds-btn-live',
		primary: 'ds-btn-primary',
		neutral: 'ds-btn-neutral',
		danger: 'ds-btn-danger'
	};
</script>

<button
	{type}
	{onclick}
	{disabled}
	{title}
	aria-label={ariaLabel}
	aria-pressed={pressed}
	class={[variantClass[variant], size === 'sm' && 'ds-btn-sm', className]}
>
	{#if children}{@render children()}{/if}
</button>
