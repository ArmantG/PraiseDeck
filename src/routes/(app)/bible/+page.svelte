<script lang="ts">
	import { onMount } from 'svelte';
	import { tryElectron } from '#lib/electron.ts';
	import { serviceStore } from '#lib/stores/service.svelte.ts';
	import { basenameFromPath } from '#lib/utils/file-path.ts';
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import SlideAlignmentControl from '#lib/components/SlideAlignmentControl.svelte';
	import SlideTextSizeControl from '#lib/components/SlideTextSizeControl.svelte';
	import PreviewFrame from '#lib/components/PreviewFrame.svelte';
	import ToastRelay from '#lib/components/ToastRelay.svelte';
	import { DEFAULT_BIBLE_FONT, FONT_OPTIONS } from '#lib/utils/projection-fonts.ts';
	import { defaultBibleSlideFontSize } from '#lib/utils/slide-text.ts';
	import type {
		Bible,
		BibleImportResult,
		BibleSearchResult,
		BibleStats,
		BibleVerseResult,
		Slide,
		Theme
	} from '#lib/types.ts';

	const RECENT_REFERENCES_KEY = 'praisedeck:bible-recent-references';

	const VERSES_PER_SLIDE_OPTIONS = [
		{ label: 'Auto', value: 0 },
		{ label: '1 verse', value: 1 },
		{ label: '2 verses', value: 2 },
		{ label: '3 verses', value: 3 }
	] as const;
	const BIBLE_COLOR_PRESETS = [
		{ id: 'warm-dark', label: 'Warm dark', background: '#151217', text: '#faf7f2' },
		{ id: 'midnight', label: 'Midnight', background: '#08111f', text: '#eef6ff' },
		{ id: 'paper', label: 'Paper', background: '#f7f2e8', text: '#201b18' }
	] as const;
	const BACKGROUND_FITS = [
		{ label: 'Cover', value: 'cover' },
		{ label: 'Contain', value: 'contain' }
	] as const;
	const BACKGROUND_POSITIONS = [
		{ label: 'Center', value: 'center' },
		{ label: 'Top', value: 'top' },
		{ label: 'Bottom', value: 'bottom' },
		{ label: 'Left', value: 'left' },
		{ label: 'Right', value: 'right' }
	] as const;

	let bibles = $state<Bible[]>([]);
	let bibleStats = $state<Record<string, BibleStats>>({});
	let selectedBibleId = $state<string>('');
	let reference = $state('John 3:16');
	let permissionConfirmed = $state(false);
	let result = $state<BibleSearchResult | null>(null);
	let message = $state('');
	let error = $state('');
	let isBusy = $state(false);
	let pendingDeleteBibleId = $state<string | null>(null);
	let bibleFontSize = $state(defaultBibleSlideFontSize);
	let bibleTextAlign = $state<NonNullable<Theme['text_align']>>('center');
	let bibleFontFamily = $state<string>(DEFAULT_BIBLE_FONT);
	let versesPerSlide = $state<(typeof VERSES_PER_SLIDE_OPTIONS)[number]['value']>(0);
	let showVerseNumbers = $state(true);
	let showReferenceFooter = $state(true);
	let bibleColorPresetId = $state<(typeof BIBLE_COLOR_PRESETS)[number]['id']>('warm-dark');
	let bibleBackgroundColor = $state('#151217');
	let bibleBackgroundImagePath = $state<string | null>(null);
	let bibleBackgroundFit = $state<(typeof BACKGROUND_FITS)[number]['value']>('cover');
	let bibleBackgroundPosition = $state<(typeof BACKGROUND_POSITIONS)[number]['value']>('center');
	let bibleBackgroundOverlayOpacity = $state(42);
	let recentReferences = $state<{ bibleId: string; reference: string; translation: string }[]>([]);

	const bibleColorPreset = $derived(
		BIBLE_COLOR_PRESETS.find((preset) => preset.id === bibleColorPresetId) ?? BIBLE_COLOR_PRESETS[0]
	);

	const bibleTheme = $derived<Theme>({
		id: 'generated-bible-theme',
		name: 'Generated Bible slide',
		type: 'bible',
		background_color: bibleBackgroundColor,
		background_image_path: bibleBackgroundImagePath,
		background_fit: bibleBackgroundFit,
		background_position: bibleBackgroundPosition,
		background_overlay_opacity: bibleBackgroundOverlayOpacity,
		text_color: bibleColorPreset.text,
		font_family: bibleFontFamily,
		font_size: bibleFontSize,
		text_align: bibleTextAlign,
		padding: '72px 88px',
		is_default: 0,
		created_at: 0
	});

	const styledResult = $derived.by((): BibleSearchResult | null => {
		if (!result) return null;
		return {
			...result,
			slides: buildBibleSlides(result)
		};
	});

	function buildVerseLine(verse: BibleVerseResult): string {
		const text = verse.text.trim();
		return showVerseNumbers ? `${verse.verse} ${text}` : text;
	}

	function estimateLineCount(verse: BibleVerseResult): number {
		return Math.max(1, Math.ceil(buildVerseLine(verse).length / 58));
	}

	function buildBibleSlides(searchResult: BibleSearchResult): Slide[] {
		const slides: Slide[] = [];
		let current: BibleVerseResult[] = [];
		let estimatedLines = 0;
		for (const verse of searchResult.verses) {
			const nextLines = estimateLineCount(verse);
			const reachedManualLimit = versesPerSlide > 0 && current.length >= versesPerSlide;
			const reachedAutoLimit =
				versesPerSlide === 0 && current.length > 0 && estimatedLines + nextLines > 5;
			if (current.length > 0 && (reachedManualLimit || reachedAutoLimit)) {
				slides.push(buildSlideFromVerses(searchResult, current));
				current = [];
				estimatedLines = 0;
			}
			current.push(verse);
			estimatedLines += nextLines;
		}
		if (current.length > 0) {
			slides.push(buildSlideFromVerses(searchResult, current));
		}
		return slides;
	}

	function buildSlideFromVerses(
		searchResult: BibleSearchResult,
		verses: BibleVerseResult[]
	): Slide {
		const slide: Slide = {
			type: 'bible',
			body: verses.map(buildVerseLine).join('\n'),
			reference: showReferenceFooter ? searchResult.reference : undefined,
			translation: showReferenceFooter ? searchResult.bible.abbreviation : undefined,
			title: searchResult.reference
		};
		return { ...slide, theme: buildBibleTheme(slide) };
	}

	function buildBibleTheme(slide: Slide): Theme {
		return {
			...bibleTheme,
			id: slide.theme?.id ?? bibleTheme.id,
			name: slide.theme?.name ?? bibleTheme.name,
			background_color: slide.theme?.background_color ?? bibleTheme.background_color,
			background_image_path: slide.theme?.background_image_path ?? bibleTheme.background_image_path,
			background_fit: slide.theme?.background_fit ?? bibleTheme.background_fit,
			background_position: slide.theme?.background_position ?? bibleTheme.background_position,
			background_overlay_opacity:
				slide.theme?.background_overlay_opacity ?? bibleTheme.background_overlay_opacity,
			text_color: slide.theme?.text_color ?? bibleTheme.text_color,
			font_family: slide.theme?.font_family ?? bibleTheme.font_family,
			font_size: bibleFontSize,
			text_align: slide.theme?.text_align ?? bibleTheme.text_align,
			padding: slide.theme?.padding ?? bibleTheme.padding,
			created_at: slide.theme?.created_at ?? bibleTheme.created_at
		};
	}

	onMount(() => {
		void loadBibles();
		loadRecentReferences();
		const refresh = () => void loadBibles();
		window.addEventListener('praisedeck:bibles-updated', refresh);
		return () => window.removeEventListener('praisedeck:bibles-updated', refresh);
	});

	function loadRecentReferences() {
		try {
			const parsed = JSON.parse(localStorage.getItem(RECENT_REFERENCES_KEY) ?? '[]');
			if (Array.isArray(parsed)) {
				recentReferences = parsed
					.filter(
						(entry) =>
							entry &&
							typeof entry.bibleId === 'string' &&
							typeof entry.reference === 'string' &&
							typeof entry.translation === 'string'
					)
					.slice(0, 8);
			}
		} catch {
			recentReferences = [];
		}
	}

	function rememberRecentReference(searchResult: BibleSearchResult) {
		const entry = {
			bibleId: searchResult.bible.id,
			reference: searchResult.reference,
			translation: searchResult.bible.abbreviation
		};
		recentReferences = [
			entry,
			...recentReferences.filter(
				(item) => item.bibleId !== entry.bibleId || item.reference !== entry.reference
			)
		].slice(0, 8);
		try {
			localStorage.setItem(RECENT_REFERENCES_KEY, JSON.stringify(recentReferences));
		} catch {
			// Ignore storage quota or disabled persistence in private contexts
		}
	}

	function useRecentReference(entry: { bibleId: string; reference: string }) {
		selectedBibleId = entry.bibleId;
		reference = entry.reference;
		void searchReference();
	}

	function chooseBibleColorPreset(presetId: (typeof BIBLE_COLOR_PRESETS)[number]['id']) {
		const preset =
			BIBLE_COLOR_PRESETS.find((entry) => entry.id === presetId) ?? BIBLE_COLOR_PRESETS[0];
		bibleColorPresetId = preset.id;
		bibleBackgroundColor = preset.background;
	}

	async function chooseBibleBackgroundImage() {
		const api = tryElectron();
		error = '';
		message = '';
		if (!api) {
			error = 'Run the desktop app to choose a Bible slide background.';
			return;
		}
		try {
			const filePath = await api.media.pickFile({
				filters: [
					{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg'] },
					{ name: 'All Files', extensions: ['*'] }
				]
			});
			if (!filePath) return;
			bibleBackgroundImagePath = filePath;
			message = `Bible background set to ${basenameFromPath(filePath)}.`;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not choose that background image.';
		}
	}

	function clearBibleBackgroundImage() {
		error = '';
		message = '';
		bibleBackgroundImagePath = null;
		message = 'Bible background image cleared.';
	}

	function backgroundImageName(filePath: string | null) {
		return filePath ? basenameFromPath(filePath) : '';
	}

	async function loadBibles() {
		const api = tryElectron();
		if (!api) {
			error = 'Bible import is only available in the desktop app.';
			return;
		}
		try {
			bibles = await api.db.bibles.list();
			selectedBibleId = selectedBibleId || bibles[0]?.id || '';
			await loadBibleStats();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not load imported Bibles.';
		}
	}

	async function loadBibleStats() {
		const api = tryElectron();
		if (!api) return;
		const entries = await Promise.all(
			bibles.map(async (bible) => [bible.id, await api.db.bibles.stats(bible.id)] as const)
		);
		bibleStats = Object.fromEntries(entries);
	}

	async function importBible() {
		error = '';
		message = '';
		if (!permissionConfirmed) {
			error = 'Confirm that your church has permission to use this Bible XML file.';
			return;
		}
		const api = tryElectron();
		if (!api) {
			error = 'Run the desktop app to import Bible XML files.';
			return;
		}
		isBusy = true;
		try {
			const filePath = await api.media.pickFile({
				kind: 'bibleXml',
				filters: [
					{ name: 'Bible XML', extensions: ['xml', 'osis'] },
					{ name: 'All Files', extensions: ['*'] }
				]
			});
			if (!filePath) return;
			const imported: BibleImportResult = await api.db.bibles.importXml(filePath);
			message = `Imported ${imported.bible.name}: ${imported.bookCount} books, ${imported.verseCount} verses.`;
			await loadBibles();
			selectedBibleId = imported.bible.id;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Bible import failed.';
		} finally {
			isBusy = false;
		}
	}

	async function searchReference() {
		error = '';
		message = '';
		result = null;
		const api = tryElectron();
		if (!api || !selectedBibleId) return;
		isBusy = true;
		try {
			result = await api.db.bibles.searchReference(selectedBibleId, reference);
			rememberRecentReference(result);
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not find that Bible reference.';
		} finally {
			isBusy = false;
		}
	}

	function formatLocalIsoDate(date = new Date()): string {
		const year = date.getFullYear();
		const month = String(date.getMonth() + 1).padStart(2, '0');
		const day = String(date.getDate()).padStart(2, '0');
		return `${year}-${month}-${day}`;
	}

	async function ensureServiceForInsert() {
		if (serviceStore.currentService) return serviceStore.currentService;
		const api = tryElectron();
		if (!api) throw new Error('Run the desktop app to create a service.');
		const service = await api.db.services.create({
			name: `Bible Service - ${new Date().toLocaleDateString()}`,
			date: formatLocalIsoDate()
		});
		await serviceStore.loadService(service);
		return service;
	}

	async function insertAsSlides() {
		if (!styledResult || isBusy) return;
		error = '';
		message = '';
		const createdNewService = !serviceStore.currentService;
		isBusy = true;
		try {
			await ensureServiceForInsert();
			await serviceStore.addBibleToService(styledResult);
			message = createdNewService
				? `Created a service and inserted ${styledResult.reference}.`
				: `Inserted ${styledResult.reference} into the current service.`;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not insert scripture slides.';
		} finally {
			isBusy = false;
		}
	}

	async function deleteBible(bible: Bible) {
		if (isBusy || pendingDeleteBibleId !== bible.id) return;
		const api = tryElectron();
		error = '';
		message = '';
		if (!api) {
			error = 'Run the desktop app to remove imported Bibles.';
			return;
		}
		isBusy = true;
		try {
			await api.db.bibles.delete(bible.id);
			if (selectedBibleId === bible.id) selectedBibleId = '';
			pendingDeleteBibleId = null;
			result = null;
			await loadBibles();
			message = `Removed ${bible.name}.`;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not remove that Bible.';
		} finally {
			isBusy = false;
		}
	}
</script>

<div class="flex h-full min-h-0 flex-col">
	<ToastRelay {error} {message} />

	<header class="ds-page-header">
		<div class="min-w-0 flex-1">
			<div class="flex flex-wrap items-center gap-2.5">
				<h2 class="text-headline font-bold tracking-tight text-ink">Bible</h2>
				{#if bibles.length > 0}
					<span class="ds-pill tone-primary">
						{bibles.length}
						{bibles.length === 1 ? 'translation' : 'translations'}
					</span>
				{/if}
			</div>
			<p class="mt-0.5 text-label text-ink-muted">
				Import permitted XML Bibles, search references, and insert readable scripture slides.
			</p>
		</div>
		<Button variant="primary" onclick={importBible} disabled={isBusy}>
			<Icon name="upload" size={15} />
			Import XML Bible
		</Button>
	</header>

	<div class="ds-editor-layout" style="--editor-columns: minmax(320px, 420px) minmax(0, 1fr);">
		<section class="min-w-0 space-y-4 overflow-auto border-r border-border bg-surface p-4">
			<label
				class="flex items-start gap-3 rounded-md border border-border bg-bg p-3 text-body text-ink"
			>
				<input type="checkbox" bind:checked={permissionConfirmed} class="mt-1 shrink-0" />
				<span>The church has permission to use the Bible XML file I import.</span>
			</label>

			<div class="ds-card space-y-3 p-3.5">
				<label class="ds-field min-w-0">
					<span>Translation</span>
					<select
						class="min-w-0"
						bind:value={selectedBibleId}
						onchange={() => (pendingDeleteBibleId = null)}
					>
						{#if bibles.length === 0}
							<option value="" disabled>Import an XML Bible above to begin</option>
						{/if}
						{#each bibles as bible (bible.id)}
							<option value={bible.id}>{bible.name} ({bible.abbreviation})</option>
						{/each}
					</select>
				</label>

				{#if selectedBibleId}
					{@const selectedBible = bibles.find((bible) => bible.id === selectedBibleId)}
					{#if selectedBible}
						<div class="rounded-md border border-border bg-bg p-3">
							<p class="text-title font-bold text-ink">{selectedBible.name}</p>
							<p class="mt-1 text-label text-ink-muted tabular-nums">
								{selectedBible.abbreviation}
								{#if bibleStats[selectedBible.id]}
									· {bibleStats[selectedBible.id].bookCount} books · {bibleStats[selectedBible.id]
										.verseCount} verses
								{/if}
							</p>
							{#if pendingDeleteBibleId === selectedBible.id}
								<div role="alert" class="ds-confirm-bar mt-3">
									<p class="min-w-0 flex-1 text-label text-ink">
										Remove {selectedBible.abbreviation} from local translations?
									</p>
									<Button
										variant="danger"
										size="sm"
										onclick={() => deleteBible(selectedBible)}
										disabled={isBusy}
									>
										Confirm delete
									</Button>
									<Button
										variant="neutral"
										size="sm"
										onclick={() => (pendingDeleteBibleId = null)}
										disabled={isBusy}
									>
										Cancel
									</Button>
								</div>
							{:else}
								<div class="mt-3">
									<Button
										variant="danger"
										size="sm"
										onclick={() => (pendingDeleteBibleId = selectedBible.id)}
										disabled={isBusy}
									>
										<Icon name="trash" size={14} />
										Delete translation
									</Button>
								</div>
							{/if}
						</div>
					{/if}
				{/if}

				<label class="ds-field min-w-0">
					<span>Reference</span>
					<input
						class="min-w-0"
						bind:value={reference}
						placeholder="John 3:16-18"
						onkeydown={(event) => event.key === 'Enter' && searchReference()}
					/>
				</label>

				<div class="flex flex-wrap gap-2">
					<Button
						variant="primary"
						onclick={searchReference}
						disabled={!selectedBibleId || !reference.trim() || isBusy}
					>
						<Icon name="search" size={14} />
						Search
					</Button>
					<Button
						variant="neutral"
						onclick={insertAsSlides}
						disabled={!styledResult || isBusy}
						title={serviceStore.currentService
							? undefined
							: 'Creates a new service before inserting'}
					>
						<Icon name="plus" size={14} />
						{serviceStore.currentService ? 'Insert as Slides' : 'Create Service & Insert'}
					</Button>
				</div>
				{#if styledResult && !serviceStore.currentService}
					<p class="text-label text-ink-muted">
						No service is loaded, so inserting will create one first.
					</p>
				{/if}

				{#if recentReferences.length > 0}
					<div class="rounded-md border border-border bg-bg p-3">
						<p class="mb-2 text-label font-semibold text-ink-muted uppercase">Recent references</p>
						<div class="flex flex-wrap gap-1.5">
							{#each recentReferences as entry (`${entry.bibleId}-${entry.reference}`)}
								<button
									type="button"
									class="rounded-md border border-border bg-surface-raised px-2.5 py-1.5 text-label text-ink transition-colors hover:border-primary/45 hover:bg-primary-soft"
									onclick={() => useRecentReference(entry)}
								>
									{entry.reference} · {entry.translation}
								</button>
							{/each}
						</div>
					</div>
				{/if}
			</div>

			<div class="ds-card space-y-3 p-3.5">
				<label class="ds-field min-w-0">
					<span>Font</span>
					<select bind:value={bibleFontFamily} class="min-w-0">
						{#each FONT_OPTIONS as option (option.value)}
							<option value={option.value}>{option.label}</option>
						{/each}
					</select>
				</label>

				<SlideTextSizeControl
					value={bibleFontSize}
					fallback={defaultBibleSlideFontSize}
					onchange={(size) => (bibleFontSize = size)}
				/>
				<SlideAlignmentControl
					value={bibleTextAlign}
					onchange={(alignment) => (bibleTextAlign = alignment)}
				/>

				<fieldset class="space-y-2.5">
					<legend class="text-label font-semibold text-ink">Bible slide settings</legend>
					<label class="ds-field min-w-0">
						<span>Verses per slide</span>
						<select bind:value={versesPerSlide} class="min-w-0">
							{#each VERSES_PER_SLIDE_OPTIONS as option (option.value)}
								<option value={option.value}>{option.label}</option>
							{/each}
						</select>
					</label>
					<div class="grid gap-2">
						<label class="flex items-center gap-2 text-body text-ink">
							<input type="checkbox" bind:checked={showVerseNumbers} />
							<span>Show verse numbers</span>
						</label>
						<label class="flex items-center gap-2 text-body text-ink">
							<input type="checkbox" bind:checked={showReferenceFooter} />
							<span>Show reference footer</span>
						</label>
					</div>
					<div class="grid grid-cols-3 gap-2">
						{#each BIBLE_COLOR_PRESETS as preset (preset.id)}
							<button
								type="button"
								class={[
									'rounded-md border px-2 py-2 text-label font-semibold transition-colors',
									bibleColorPresetId === preset.id
										? 'border-primary bg-primary-soft text-primary'
										: 'border-control-border bg-bg text-ink-muted hover:text-ink'
								]}
								aria-pressed={bibleColorPresetId === preset.id}
								onclick={() => chooseBibleColorPreset(preset.id)}
							>
								<span
									class="mb-1 block h-5 rounded-sm border border-border"
									style="background: {preset.background};"
								></span>
								{preset.label}
							</button>
						{/each}
					</div>
				</fieldset>

				<fieldset class="space-y-3 border-t border-border pt-3">
					<legend class="text-label font-semibold text-ink">Bible slide background</legend>
					<div class="grid gap-3">
						<label class="ds-field min-w-0">
							<span>Custom color</span>
							<input type="color" bind:value={bibleBackgroundColor} />
						</label>
						<div class="flex flex-wrap gap-2">
							<Button variant="neutral" size="sm" onclick={chooseBibleBackgroundImage}>
								<Icon name="image" size={14} />
								Choose image
							</Button>
							<Button
								variant="neutral"
								size="sm"
								onclick={clearBibleBackgroundImage}
								disabled={!bibleBackgroundImagePath}
							>
								Clear image
							</Button>
						</div>
					</div>
					{#if bibleBackgroundImagePath}
						<div class="grid gap-3 sm:grid-cols-2">
							<label class="ds-field min-w-0">
								<span>Image fit</span>
								<select bind:value={bibleBackgroundFit} class="min-w-0">
									{#each BACKGROUND_FITS as fit (fit.value)}
										<option value={fit.value}>{fit.label}</option>
									{/each}
								</select>
							</label>
							<label class="ds-field min-w-0">
								<span>Image position</span>
								<select bind:value={bibleBackgroundPosition} class="min-w-0">
									{#each BACKGROUND_POSITIONS as position (position.value)}
										<option value={position.value}>{position.label}</option>
									{/each}
								</select>
							</label>
							<label class="ds-field min-w-0 sm:col-span-2">
								<span>Dark overlay ({bibleBackgroundOverlayOpacity}%)</span>
								<input
									type="range"
									min="0"
									max="80"
									step="5"
									class="min-w-0"
									bind:value={bibleBackgroundOverlayOpacity}
								/>
							</label>
						</div>
						<p class="truncate rounded-md bg-bg px-3 py-2 text-label text-ink-muted">
							Image: {backgroundImageName(bibleBackgroundImagePath)}
						</p>
					{/if}
				</fieldset>
			</div>
		</section>

		<section class="min-w-0 overflow-auto p-6">
			{#if styledResult}
				<div class="mb-4 flex flex-wrap items-baseline justify-between gap-2">
					<div>
						<h3 class="text-title font-bold text-ink">{styledResult.reference}</h3>
						<p class="text-body text-ink-muted">
							{styledResult.bible.name} ({styledResult.bible.abbreviation})
						</p>
					</div>
					<span class="ds-pill tone-primary">
						{styledResult.slides.length}
						{styledResult.slides.length === 1 ? 'slide' : 'slides'}
					</span>
				</div>
				<div class="grid gap-4 lg:grid-cols-2">
					{#each styledResult.slides as slide, index (`${styledResult.reference}-${index}`)}
						<div class="ds-card p-3">
							<div class="mb-2 flex items-center justify-between gap-2">
								<span class="ds-pill">Slide {index + 1}</span>
							</div>
							<PreviewFrame {slide} showTextFit />
						</div>
					{/each}
				</div>
			{:else}
				<div class="ds-empty-state-wrap is-centered">
					<div class="ds-empty-state">
						<div class="mb-2 flex justify-center text-ink-muted">
							<Icon name="book-open" size={28} />
						</div>
						<h3>No scripture preview yet</h3>
						<p>
							Import a Zefania, OSIS, or simple Bible XML file, then search a reference to preview
							readable scripture slides.
						</p>
					</div>
				</div>
			{/if}
		</section>
	</div>
</div>
