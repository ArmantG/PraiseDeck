<script lang="ts">
	import type { ClassValue } from 'svelte/elements';

	export type IconName =
		| 'home'
		| 'play'
		| 'shield-check'
		| 'music'
		| 'book-open'
		| 'film'
		| 'layers'
		| 'monitor'
		| 'wrench'
		| 'plus'
		| 'sparkles'
		| 'arrow-up'
		| 'arrow-down'
		| 'arrow-left'
		| 'arrow-right'
		| 'copy'
		| 'trash'
		| 'edit'
		| 'check'
		| 'x'
		| 'alert-triangle'
		| 'eye'
		| 'eye-off'
		| 'pause'
		| 'square'
		| 'snowflake'
		| 'maximize'
		| 'minimize'
		| 'keyboard'
		| 'file-text'
		| 'search'
		| 'refresh'
		| 'undo'
		| 'redo'
		| 'link'
		| 'download'
		| 'upload'
		| 'sliders'
		| 'clock'
		| 'image'
		| 'volume'
		| 'chevron-right'
		| 'calendar'
		| 'split'
		| 'heart';

	interface Props {
		name: IconName;
		size?: number;
		class?: ClassValue;
	}

	let { name, size = 16, class: className }: Props = $props();
</script>

<svg
	class={['pd-icon shrink-0', className]}
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="1.8"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
>
	{#if name === 'home'}
		<path d="M3 10.5L12 3l9 7.5" />
		<path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />
	{:else if name === 'play'}
		<polygon points="6 4 20 12 6 20 6 4" />
	{:else if name === 'shield-check'}
		<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
		<path d="m9 12 2 2 4-4" />
	{:else if name === 'music'}
		<path d="M9 18V5l12-2v13" />
		<circle cx="6" cy="18" r="3" />
		<circle cx="18" cy="16" r="3" />
	{:else if name === 'book-open'}
		<path d="M2 4h7a4 4 0 0 1 3 1.4A4 4 0 0 1 15 4h7v15h-7a3 3 0 0 0-3 2 3 3 0 0 0-3-2H2z" />
		<path d="M12 5.4V21" />
	{:else if name === 'film'}
		<rect x="3" y="4" width="18" height="16" rx="2" />
		<path d="M7 4v16M17 4v16M3 8h4M3 12h18M3 16h4M17 8h4M17 16h4" />
	{:else if name === 'layers'}
		<polygon points="12 3 3 8 12 13 21 8 12 3" />
		<polyline points="3 12.5 12 17.5 21 12.5" />
		<polyline points="3 17 12 22 21 17" />
	{:else if name === 'monitor'}
		<rect x="2" y="4" width="20" height="13" rx="2" />
		<path d="M8 21h8M12 17v4" />
	{:else if name === 'wrench'}
		<path
			d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z"
		/>
	{:else if name === 'plus'}
		<path d="M12 5v14M5 12h14" />
	{:else if name === 'sparkles'}
		<path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
		<path d="M19 3v4M21 5h-4M5 17v4M7 19H3" />
	{:else if name === 'arrow-up'}
		<path d="m12 19V5M5 12l7-7 7 7" />
	{:else if name === 'arrow-down'}
		<path d="M12 5v14M5 12l7 7 7-7" />
	{:else if name === 'arrow-left'}
		<path d="M19 12H5M12 19l-7-7 7-7" />
	{:else if name === 'arrow-right'}
		<path d="M5 12h14M12 5l7 7-7 7" />
	{:else if name === 'copy'}
		<rect x="9" y="9" width="12" height="12" rx="2" />
		<path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
	{:else if name === 'trash'}
		<path
			d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"
		/>
		<path d="M10 11v6M14 11v6" />
	{:else if name === 'edit'}
		<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
		<path d="M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4Z" />
	{:else if name === 'check'}
		<polyline points="20 6 9 17 4 12" />
	{:else if name === 'x'}
		<path d="M18 6 6 18M6 6l12 12" />
	{:else if name === 'alert-triangle'}
		<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
		<path d="M12 9v4M12 17h.01" />
	{:else if name === 'eye'}
		<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
		<circle cx="12" cy="12" r="3" />
	{:else if name === 'eye-off'}
		<path d="M17.9 17.9A10.9 10.9 0 0 1 12 19c-6.5 0-10-7-10-7a18.5 18.5 0 0 1 5.1-5.9" />
		<path d="M9.9 4.2A10.6 10.6 0 0 1 12 4c6.5 0 10 8 10 8a18.5 18.5 0 0 1-2.2 3.2" />
		<path d="m2 2 20 20" />
	{:else if name === 'pause'}
		<rect x="6" y="4" width="4" height="16" rx="1" />
		<rect x="14" y="4" width="4" height="16" rx="1" />
	{:else if name === 'square'}
		<rect x="5" y="5" width="14" height="14" rx="2" />
	{:else if name === 'snowflake'}
		<path d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9 4.9 19.1" />
	{:else if name === 'maximize'}
		<path
			d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3"
		/>
	{:else if name === 'minimize'}
		<path
			d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3"
		/>
	{:else if name === 'keyboard'}
		<rect x="2" y="5" width="20" height="14" rx="2" />
		<path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M18 13h.01M8 17h8" />
	{:else if name === 'file-text'}
		<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
		<polyline points="14 2 14 8 20 8" />
		<path d="M8 13h8M8 17h6" />
	{:else if name === 'search'}
		<circle cx="11" cy="11" r="7" />
		<path d="m21 21-4.3-4.3" />
	{:else if name === 'refresh'}
		<path d="M3 12a9 9 0 0 1 15-6.7L21 8" />
		<polyline points="21 3 21 8 16 8" />
		<path d="M21 12a9 9 0 0 1-15 6.7L3 16" />
		<polyline points="3 21 3 16 8 16" />
	{:else if name === 'undo'}
		<path d="M9 14 4 9l5-5" />
		<path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
	{:else if name === 'redo'}
		<path d="m15 14 5-5-5-5" />
		<path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
	{:else if name === 'link'}
		<path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1" />
		<path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7.1 7.1l1.1-1.1" />
	{:else if name === 'download'}
		<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
		<polyline points="7 10 12 15 17 10" />
		<line x1="12" y1="15" x2="12" y2="3" />
	{:else if name === 'upload'}
		<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
		<polyline points="17 8 12 3 7 8" />
		<line x1="12" y1="3" x2="12" y2="15" />
	{:else if name === 'sliders'}
		<line x1="4" y1="21" x2="4" y2="14" />
		<line x1="4" y1="10" x2="4" y2="3" />
		<line x1="12" y1="21" x2="12" y2="12" />
		<line x1="12" y1="8" x2="12" y2="3" />
		<line x1="20" y1="21" x2="20" y2="16" />
		<line x1="20" y1="12" x2="20" y2="3" />
		<line x1="1" y1="14" x2="7" y2="14" />
		<line x1="9" y1="8" x2="15" y2="8" />
		<line x1="17" y1="16" x2="23" y2="16" />
	{:else if name === 'clock'}
		<circle cx="12" cy="12" r="9" />
		<polyline points="12 7 12 12 15.5 14" />
	{:else if name === 'image'}
		<rect x="3" y="4" width="18" height="16" rx="2" />
		<circle cx="8.5" cy="9.5" r="1.5" />
		<path d="m21 15-5-5-11 10" />
	{:else if name === 'volume'}
		<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
		<path d="M15.5 8.5a5 5 0 0 1 0 7" />
		<path d="M19 5.5a9.5 9.5 0 0 1 0 13" />
	{:else if name === 'chevron-right'}
		<polyline points="9 18 15 12 9 6" />
	{:else if name === 'calendar'}
		<rect x="3" y="4" width="18" height="17" rx="2" />
		<path d="M16 2v4M8 2v4M3 10h18" />
	{:else if name === 'split'}
		<path d="M16 3h5v5M8 3H3v5" />
		<path d="M12 22v-8.3a4 4 0 0 0-1.2-2.8L3 3" />
		<path d="m15 9 6-6" />
	{:else if name === 'heart'}
		<path
			d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"
		/>
	{/if}
</svg>
