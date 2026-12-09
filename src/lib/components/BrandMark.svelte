<script lang="ts">
	import type { ClassValue } from 'svelte/elements';

	type BrandMarkSize = 'sm' | 'md' | 'lg' | 'xl';

	let {
		size = 'md',
		label = '',
		class: className
	}: {
		size?: BrandMarkSize;
		label?: string;
		class?: ClassValue;
	} = $props();

	const uid = $props.id();
	const shellId = $derived(`${uid}-shell`);
	const screenId = $derived(`${uid}-screen`);
	const pixels = $derived(size === 'sm' ? 28 : size === 'lg' ? 72 : size === 'xl' ? 148 : 40);
</script>

<svg
	class={['pd-brand-mark', className]}
	width={pixels}
	height={pixels}
	viewBox="0 0 128 128"
	role={label ? 'img' : undefined}
	aria-hidden={label ? undefined : 'true'}
	aria-labelledby={label ? `${uid}-title` : undefined}
>
	{#if label}
		<title id={`${uid}-title`}>{label}</title>
	{/if}
	<defs>
		<linearGradient id={shellId} x1="18" x2="110" y1="18" y2="108" gradientUnits="userSpaceOnUse">
			<stop stop-color="var(--brand-mark-shell, #262D3A)" />
			<stop offset="1" stop-color="#162238" />
		</linearGradient>
		<linearGradient id={screenId} x1="32" x2="98" y1="34" y2="82" gradientUnits="userSpaceOnUse">
			<stop stop-color="var(--brand-mark-screen-start, #3B74D6)" />
			<stop offset="0.62" stop-color="var(--brand-mark-screen-middle, #254B8F)" />
			<stop offset="1" stop-color="var(--brand-mark-screen-end, #162238)" />
		</linearGradient>
	</defs>
	<rect width="128" height="128" rx="28" fill="#F4F6FA" />
	<path
		d="M28.5 32c0-9.9 8.1-18 18-18h55c9.9 0 18 8.1 18 18v39c0 9.9-8.1 18-18 18h-55c-9.9 0-18-8.1-18-18z"
		fill="#D6DCE6"
	/>
	<path
		d="M18 38c0-12.2 9.8-22 22-22h58c12.2 0 22 9.8 22 22v43c0 12.2-9.8 22-22 22H40c-12.2 0-22-9.8-22-22z"
		fill={`url(#${shellId})`}
	/>
	<rect x="32" y="34" width="68" height="52" rx="8" fill={`url(#${screenId})`} />
	<path d="M43 51h31M43 62h42M43 73h24" stroke="#F8F5F1" stroke-width="6" stroke-linecap="round" />
	<path d="M80 57l16 9-16 9z" fill="#F8F5F1" />
	<circle cx="101" cy="27" r="9" fill="#1E8A4A" />
	<circle cx="101" cy="27" r="3.75" fill="#E8F7EE" />
	<path d="M59 103h13v11H59z" fill="#1E2430" />
	<path d="M44 119h44" stroke="#1E2430" stroke-width="8" stroke-linecap="round" />
</svg>

<style>
	.pd-brand-mark {
		display: block;
		flex: none;
	}
</style>
