<script lang="ts">
	import { Button as SdkButton } from '@ui-sdk/svelte/button';
	import { untrack } from 'svelte';
	import Button from '#lib/components/Button.svelte';
	import SlideAlignmentControl from '#lib/components/SlideAlignmentControl.svelte';
	import SlideTextSizeControl from '#lib/components/SlideTextSizeControl.svelte';
	import PreviewFrame from '#lib/components/PreviewFrame.svelte';
	import { tryElectron } from '#lib/electron.ts';
	import type { Slide, Theme } from '#lib/types.ts';
	import { basenameFromPath, extensionFromPath } from '#lib/utils/file-path.ts';
	import { cloneSlideForIpc } from '#lib/utils/ipc-slide.ts';
	import { DEFAULT_BIBLE_FONT, FONT_OPTIONS } from '#lib/utils/projection-fonts.ts';
	import {
		defaultBibleSlideFontSize,
		defaultTextSlideFontSize,
		standardSlidePositions
	} from '#lib/utils/slide-text.ts';

	let {
		slide,
		onsave,
		oncancel
	}: {
		slide: Slide;
		onsave: (slide: Slide, applyAppearanceToItem: boolean) => Promise<void>;
		oncancel: () => void;
	} = $props();

	type DraftSlide = Slide & { theme: Theme };

	function createDraft(source: Slide): DraftSlide {
		const copy = cloneSlideForIpc(source);
		const theme = copy.theme;
		return {
			...copy,
			title: copy.title ?? '',
			body: copy.body ?? '',
			reference: copy.reference ?? '',
			translation: copy.translation ?? '',
			theme: {
				...theme,
				id: theme?.id ?? 'service-slide-appearance',
				name: theme?.name ?? 'Service slide appearance',
				type: theme?.type ?? (copy.type === 'bible' ? 'bible' : 'sermon'),
				background_color: theme?.background_color ?? '#151217',
				background_image_path: theme?.background_image_path ?? null,
				background_fit: theme?.background_fit ?? 'cover',
				background_position: theme?.background_position ?? 'center',
				background_overlay_opacity: theme?.background_overlay_opacity ?? 42,
				text_color: theme?.text_color ?? '#faf7f2',
				font_family:
					theme?.font_family ??
					(copy.type === 'bible' ? DEFAULT_BIBLE_FONT : FONT_OPTIONS[0].value),
				font_size:
					theme?.font_size ??
					(copy.type === 'bible' ? defaultBibleSlideFontSize : defaultTextSlideFontSize),
				text_align: theme?.text_align ?? 'center',
				padding: theme?.padding ?? '72px 88px',
				is_default: theme?.is_default ?? 0,
				created_at: theme?.created_at ?? 0
			}
		};
	}

	let draft = $state<DraftSlide>(untrack(() => createDraft(slide)));
	let applyAppearanceToItem = $state(false);
	let isSaving = $state(false);
	let isChoosingImage = $state(false);
	let error = $state('');
	const isBusy = $derived(isSaving || isChoosingImage);
	const knownFont = $derived(FONT_OPTIONS.some((font) => font.value === draft.theme.font_family));
	const positionKnown = $derived(
		standardSlidePositions.some((position) => position.value === draft.theme.padding)
	);
	let customMargins = $state(false);
	const showCustomMargins = $derived(customMargins || !positionKnown);

	async function saveSlide(event: SubmitEvent) {
		event.preventDefault();
		if (isBusy) return;
		error = '';
		isSaving = true;
		try {
			await onsave(cloneSlideForIpc(draft), applyAppearanceToItem);
		} catch (cause) {
			error = cause instanceof Error ? cause.message : 'Could not save this slide. Try again.';
		} finally {
			isSaving = false;
		}
	}

	function changeTextPosition(event: Event & { currentTarget: HTMLSelectElement }) {
		const position = event.currentTarget.value;
		customMargins = position === 'custom';
		if (!customMargins) draft.theme.padding = position;
	}

	async function chooseImage() {
		if (isBusy) return;
		const api = tryElectron();
		if (!api) {
			error = 'Run the desktop app to choose an image.';
			return;
		}
		error = '';
		isChoosingImage = true;
		try {
			const filePath = await api.media.pickFile({
				filters: [
					{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg'] }
				]
			});
			if (!filePath) return;
			if (
				!/^(?:\/|[A-Za-z]:[\\/]|\\\\)/.test(filePath) ||
				!['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg'].includes(extensionFromPath(filePath))
			) {
				throw new Error('Choose a local PNG, JPG, WebP, GIF, BMP, or SVG image.');
			}
			draft.theme.background_image_path = filePath;
		} catch (cause) {
			error = cause instanceof Error ? cause.message : 'Could not choose that image.';
		} finally {
			isChoosingImage = false;
		}
	}
</script>

<form
	class="service-slide-editor ds-card flex min-h-0 flex-1 flex-col overflow-hidden"
	aria-label="Edit service slide"
	aria-busy={isBusy}
	onsubmit={saveSlide}
>
	<div
		class="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-raised px-4 py-3 shadow-(--surface-highlight)"
	>
		<div>
			<h3 class="text-title font-semibold text-ink">Edit slide</h3>
			<p class="text-label text-ink-muted">Changes apply to this service only.</p>
		</div>
		<div class="flex gap-2">
			<SdkButton
				type="submit"
				class="ds-btn-primary aria-disabled:cursor-not-allowed aria-disabled:opacity-45"
				disabled={isBusy}
				focusableWhenDisabled
			>
				{isSaving ? 'Saving…' : 'Save slide'}
			</SdkButton>
			<Button variant="neutral" onclick={oncancel} disabled={isBusy}>Cancel</Button>
		</div>
	</div>

	<div
		class="service-slide-layout grid min-h-0 flex-1 content-start items-start gap-4 overflow-y-auto bg-surface p-4"
	>
		{#if error}
			<p class="col-span-full rounded-sm bg-danger-soft p-3 text-body text-danger" role="alert">
				{error}
			</p>
		{/if}

		<fieldset class="grid min-w-0 gap-3" disabled={isBusy}>
			<label class="ds-field">
				<span>Slide title</span>
				<input
					{@attach (element) => element.focus({ preventScroll: true })}
					bind:value={draft.title}
					maxlength="300"
				/>
			</label>
			<label class="ds-field">
				<span>Slide text</span>
				<textarea
					bind:value={draft.body}
					rows="7"
					maxlength="50000"
					required={draft.type === 'bible'}></textarea>
			</label>
			{#if draft.type === 'bible'}
				<div class="grid gap-3 sm:grid-cols-[2fr_1fr]">
					<label class="ds-field">
						<span>Scripture reference</span>
						<input bind:value={draft.reference} maxlength="200" />
					</label>
					<label class="ds-field">
						<span>Translation</span>
						<input bind:value={draft.translation} maxlength="80" />
					</label>
				</div>
			{/if}

			<details class="border-t border-border pt-3">
				<summary class="cursor-pointer text-body font-semibold text-ink">Appearance</summary>
				<div class="service-slide-appearance mt-3 grid gap-3">
					<label class="ds-field">
						<span>Font</span>
						<select bind:value={draft.theme.font_family}>
							{#if !knownFont}
								<option value={draft.theme.font_family}>{draft.theme.font_family}</option>
							{/if}
							{#each FONT_OPTIONS as font (font.value)}
								<option value={font.value}>{font.label}</option>
							{/each}
						</select>
					</label>
					<SlideTextSizeControl
						value={draft.theme.font_size}
						fallback={draft.type === 'bible' ? defaultBibleSlideFontSize : defaultTextSlideFontSize}
						onchange={(size) => (draft.theme.font_size = size)}
					/>
					<SlideAlignmentControl
						value={draft.theme.text_align}
						onchange={(alignment) => (draft.theme.text_align = alignment)}
					/>
					<label class="ds-field">
						<span>Text color</span>
						<input type="color" bind:value={draft.theme.text_color} />
					</label>
					<label class="ds-field">
						<span>Background color</span>
						<input type="color" bind:value={draft.theme.background_color} />
					</label>
					<label class="ds-field">
						<span>Text position</span>
						<select
							value={showCustomMargins ? 'custom' : draft.theme.padding}
							onchange={changeTextPosition}
						>
							{#each standardSlidePositions as position (position.value)}
								<option value={position.value}>{position.label}</option>
							{/each}
							<option value="custom">Custom margins</option>
						</select>
					</label>
					{#if showCustomMargins}
						<label class="ds-field">
							<span>Text margins</span>
							<input bind:value={draft.theme.padding} maxlength="80" placeholder="72px 88px" />
						</label>
					{/if}
				</div>

				<div class="mt-4 grid gap-3">
					<div class="flex flex-wrap items-center gap-2">
						<Button variant="neutral" onclick={chooseImage} disabled={isBusy}>
							{isChoosingImage ? 'Choosing…' : 'Choose image'}
						</Button>
						{#if draft.theme.background_image_path}
							<Button
								variant="neutral"
								onclick={() => (draft.theme.background_image_path = null)}
								disabled={isBusy}
							>
								Remove image
							</Button>
						{/if}
					</div>
					{#if draft.theme.background_image_path}
						<p class="text-label break-words text-ink-muted">
							{basenameFromPath(draft.theme.background_image_path)}
						</p>
						<div class="grid gap-3 sm:grid-cols-2">
							<label class="ds-field">
								<span>Image fit</span>
								<select bind:value={draft.theme.background_fit}>
									<option value="cover">Cover</option>
									<option value="contain">Contain</option>
								</select>
							</label>
							<label class="ds-field">
								<span>Image position</span>
								<select bind:value={draft.theme.background_position}>
									<option value="center">Center</option>
									<option value="top">Top</option>
									<option value="bottom">Bottom</option>
									<option value="left">Left</option>
									<option value="right">Right</option>
								</select>
							</label>
						</div>
						<label class="ds-field">
							<span>Dark overlay ({draft.theme.background_overlay_opacity}%)</span>
							<input
								type="range"
								min="0"
								max="80"
								step="1"
								bind:value={draft.theme.background_overlay_opacity}
							/>
						</label>
					{/if}
				</div>
			</details>

			<label class="flex items-start gap-2 text-label text-ink">
				<input type="checkbox" bind:checked={applyAppearanceToItem} class="mt-0.5" />
				<span>Apply appearance to all slides in this item</span>
			</label>
		</fieldset>

		<div class="service-slide-draft min-w-0">
			<PreviewFrame slide={draft} label="Draft preview" showTextFit />
		</div>
	</div>
</form>

<style>
	.service-slide-editor {
		container-type: inline-size;
	}

	.service-slide-draft {
		order: -1;
	}

	@container (min-width: 420px) {
		.service-slide-layout {
			grid-template-columns: minmax(0, 1fr) minmax(132px, 38%);
		}

		.service-slide-draft {
			position: sticky;
			top: 0;
			order: 0;
		}
	}

	@container (min-width: 700px) {
		.service-slide-appearance {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
</style>
