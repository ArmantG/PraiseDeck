<script lang="ts">
	import BrandMark from '#lib/components/BrandMark.svelte';
	import OutputStage from '#lib/components/OutputStage.svelte';
	import SlideOutputContent from '#lib/components/SlideOutputContent.svelte';
	import type { OutputMode, Slide } from '#lib/types.ts';
	import { colorContrast } from '#lib/utils/color-contrast.ts';
	import type { SlideTextFit } from '#lib/utils/fit-slide-text.ts';

	let textFit = $state<SlideTextFit | null>(null);

	interface Props {
		slide?: Slide | null;
		label?: string;
		variant?: 'live' | 'selected' | 'next' | 'neutral';
		mode?: OutputMode;
		showTextFit?: boolean;
	}

	let {
		slide = null,
		label,
		variant = 'neutral',
		mode = 'live',
		showTextFit = false
	}: Props = $props();

	const isTextSlide = $derived(slide?.type === 'text' || slide?.type === 'bible');
	const contrast = $derived(
		showTextFit && isTextSlide && !slide?.theme?.background_image_path
			? colorContrast(
					slide?.theme?.text_color ?? '#faf7f2',
					slide?.theme?.background_color ?? '#151217'
				)
			: null
	);

	const frameClass = $derived(
		variant === 'live' ? 'is-live' : variant === 'selected' ? 'is-selected' : ''
	);

	const labelText = $derived(
		label ??
			(variant === 'live'
				? 'LIVE'
				: variant === 'selected'
					? 'SELECTED'
					: variant === 'next'
						? 'NEXT'
						: '')
	);

	const modeTag = $derived(
		variant === 'live' && mode !== 'live'
			? mode === 'test-pattern'
				? 'TEST'
				: mode.toUpperCase()
			: ''
	);
</script>

<div class="flex flex-col gap-1.5">
	{#if labelText}
		<div class="flex items-center justify-between gap-2">
			<span
				class={[
					'inline-flex items-center gap-1.5 text-label font-bold tracking-wide uppercase',
					{
						'text-live': variant === 'live',
						'text-primary': variant === 'selected',
						'text-ink-muted': variant === 'next' || variant === 'neutral'
					}
				]}
			>
				{#if variant === 'live' && mode === 'live'}
					<span class="ds-live-dot is-pulsing" aria-hidden="true"></span>
				{/if}
				<span>{labelText}</span>
			</span>
			{#if modeTag}
				<span class="ds-pill">{modeTag}</span>
			{/if}
		</div>
	{/if}
	<div class="ds-preview-frame {frameClass}" style="width: 100%;">
		{#if mode === 'hidden' || mode === 'blank'}
			<div class="text-center text-label opacity-80">
				{#if mode === 'blank'}
					Blank screen
				{:else}
					Output hidden
				{/if}
			</div>
		{:else if mode === 'logo'}
			<div class="grid place-items-center gap-2 text-center" style="color: #f8f5f1;">
				<BrandMark size="lg" />
				<div style="font-size: 0.9rem; font-weight: 750; letter-spacing: 0;">PraiseDeck</div>
			</div>
		{:else if mode === 'test-pattern'}
			<div class="text-center" style="color: #fff;">
				<div style="font-size: 1.5rem; font-weight: 700;">TEST OUTPUT</div>
			</div>
		{:else}
			<OutputStage>
				<SlideOutputContent
					{slide}
					onFit={(fit) => {
						textFit = fit;
					}}
				/>
			</OutputStage>
		{/if}
	</div>
	{#if mode === 'live' && isTextSlide && textFit}
		{#if showTextFit}
			<div
				class="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-border bg-bg px-2.5 py-2 text-label text-ink-muted tabular-nums"
			>
				<span>
					Projected text <strong class="text-ink">{Math.floor(textFit.fontSize)} px</strong>
				</span>
				{#if Math.floor(textFit.fontSize) < Math.floor(textFit.preferredSize)}
					<span>Fit from {Math.floor(textFit.preferredSize)} px</span>
				{/if}
				{#if contrast !== null}
					<span>
						Contrast <strong class={contrast < 4.5 ? 'text-ready' : 'text-live'}>
							{contrast.toFixed(1)}:1
						</strong>
					</span>
				{/if}
			</div>
		{/if}
		{#if textFit.overflow || textFit.fontSize < 28}
			<p class="text-label text-ready" role="status">
				{#if textFit.overflow}Text exceeds the safe area.{:else}Text fits below 28 px.{/if}
				Split this into shorter slides for easier reading.
			</p>
		{/if}
		{#if showTextFit && contrast !== null && contrast < 4.5}
			<p class="text-label text-ready" role="status">
				Choose a text or background color with more contrast.
			</p>
		{/if}
	{/if}
</div>
