<script lang="ts">
	import BibleSlideBody from '#lib/components/BibleSlideBody.svelte';
	import { slideBackgroundStyle, slideTextShadow } from '#lib/utils/slide-background.ts';
	import { toMediaUrl } from '#lib/utils/media-url.ts';
	import {
		defaultBibleSlideFontSize,
		defaultTextSlideFontSize,
		liveSlideFontSize
	} from '#lib/utils/slide-text.ts';
	import type { Slide } from '#lib/types.ts';
	import { projectionFontFamily } from '#lib/utils/projection-fonts.ts';
	import { fitSlideText, stagePadding, type SlideTextFit } from '#lib/utils/fit-slide-text.ts';

	let { slide, onFit }: { slide: Slide | null; onFit?: (fit: SlideTextFit) => void } = $props();

	const mediaUrl = $derived(slide?.filePath ? toMediaUrl(slide.filePath) : '');
</script>

{#if !slide}
	<div class="slide-output-empty">—</div>
{:else if slide.type === 'text'}
	<div
		class="slide-output-text"
		{@attach (node) => fitSlideText(node, slide, onFit)}
		style="padding: {stagePadding(
			slide.theme?.padding ?? undefined
		)}; background: {slideBackgroundStyle(slide)};"
	>
		<div
			class="slide-output-copy slide-output-copy-text"
			style="color: {slide.theme?.text_color ?? '#faf7f2'}; font-family: {projectionFontFamily(
				slide.theme?.font_family
			)}; font-size: {liveSlideFontSize(
				slide,
				defaultTextSlideFontSize
			)}; line-height: 1.14; text-align: {slide.theme?.text_align ??
				'center'}; white-space: pre-wrap; text-wrap: balance; text-shadow: {slideTextShadow(
				slide
			)};"
		>
			{slide.body}
		</div>
	</div>
{:else if slide.type === 'bible'}
	<div
		class="slide-output-bible"
		{@attach (node) => fitSlideText(node, slide, onFit)}
		style="color: {slide.theme?.text_color ?? '#faf7f2'}; padding: {stagePadding(
			slide.theme?.padding ?? undefined
		)}; background: {slideBackgroundStyle(slide)};"
	>
		<p
			class="slide-output-copy slide-output-copy-bible"
			style="font-family: {projectionFontFamily(
				slide.theme?.font_family,
				true
			)}; font-size: {liveSlideFontSize(slide, defaultBibleSlideFontSize)}; text-align: {slide.theme
				?.text_align ?? 'center'}; text-shadow: {slideTextShadow(slide)};"
		>
			<BibleSlideBody body={slide.body ?? ''} />
		</p>
		{#if slide.reference}
			<footer style:text-shadow={slideTextShadow(slide)}>
				{slide.reference}{#if slide.translation}
					— {slide.translation}{/if}
			</footer>
		{/if}
	</div>
{:else if slide.type === 'image' && slide.filePath}
	<img src={mediaUrl} alt={slide.title ?? ''} class="slide-output-media" />
{:else if slide.type === 'video' && slide.filePath}
	<div class="slide-output-placeholder">
		<div>▶ Video</div>
		{#if slide.title}<p>{slide.title}</p>{/if}
	</div>
{:else if slide.type === 'audio' && slide.filePath}
	<div class="slide-output-placeholder">
		<div>♪ Audio</div>
		{#if slide.title}<p>{slide.title}</p>{/if}
	</div>
{:else}
	<div class="slide-output-empty">—</div>
{/if}

<style>
	.slide-output-text,
	.slide-output-bible,
	.slide-output-placeholder,
	.slide-output-empty {
		width: 100%;
		height: 100%;
	}

	.slide-output-text,
	.slide-output-placeholder,
	.slide-output-empty {
		display: grid;
		place-items: center;
	}

	.slide-output-bible {
		display: grid;
		align-content: center;
		justify-items: center;
		gap: 28px;
	}

	.slide-output-copy {
		width: 100%;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.slide-output-bible p {
		margin: 0;
		font-weight: 500;
		line-height: 1.24;
		text-wrap: balance;
	}

	.slide-output-bible footer {
		width: 100%;
		overflow-wrap: anywhere;
		font:
			650 28px/1.25 'Inter Variable',
			Inter,
			'Segoe UI',
			system-ui,
			sans-serif;
		text-align: center;
	}

	.slide-output-media {
		width: 100%;
		height: 100%;
		object-fit: contain;
	}

	.slide-output-placeholder {
		background: #151217;
		color: #888;
		font-family: 'Inter Variable', Inter, 'Segoe UI', system-ui, sans-serif;
		font-size: 2rem;
		text-align: center;
	}

	.slide-output-placeholder p {
		margin: 12px 0 0;
		font-size: 1.25rem;
	}

	.slide-output-empty {
		background: #151217;
		color: #555;
		font-family: 'Inter Variable', Inter, 'Segoe UI', system-ui, sans-serif;
		font-size: 2rem;
	}
</style>
