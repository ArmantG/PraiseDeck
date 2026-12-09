<script lang="ts">
	import { Button as SdkButton } from '@ui-sdk/svelte/button';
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
	import type { Slide, SlideGroup, SlideGroupSlideInput, Theme } from '#lib/types.ts';
	import { colorContrast } from '#lib/utils/color-contrast.ts';
	import { FONT_OPTIONS } from '#lib/utils/projection-fonts.ts';
	import { standardSlidePositions } from '#lib/utils/slide-text.ts';

	type DraftSlide = Pick<
		SlideGroupSlideInput,
		| 'title'
		| 'body'
		| 'background_color'
		| 'background_image_path'
		| 'background_fit'
		| 'background_position'
		| 'background_overlay_opacity'
		| 'text_color'
		| 'font_family'
		| 'font_size'
		| 'text_align'
		| 'padding'
	>;

	const BACKGROUND_PRESETS = [
		{ label: 'Warm dark', color: '#151217' },
		{ label: 'Midnight', color: '#08111f' },
		{ label: 'Deep plum', color: '#2f1027' },
		{ label: 'Paper', color: '#f7f2e8' }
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
	const TEXT_COLOR_PRESETS = [
		{ label: 'Warm white', value: '#faf7f2' },
		{ label: 'Soft blue white', value: '#eef6ff' },
		{ label: 'Charcoal', value: '#201b18' },
		{ label: 'Amber', value: '#f8d68a' }
	] as const;
	function createDraftSlide(overrides: Partial<DraftSlide> = {}): DraftSlide {
		return {
			title: '',
			body: '',
			background_color: '#151217',
			background_image_path: null,
			background_fit: 'cover',
			background_position: 'center',
			background_overlay_opacity: 42,
			text_color: '#faf7f2',
			font_family: 'Inter, Segoe UI, system-ui, sans-serif',
			font_size: '3rem',
			text_align: 'center',
			padding: '72px 88px',
			...overrides
		};
	}

	function slideGroupPayload() {
		return {
			name: isGroup ? name.trim() : slides[0].title?.trim() || name.trim() || 'Untitled slide',
			slides: slides.map((slide) => ({
				title: slide.title ?? null,
				body: slide.body ?? null,
				background_color: slide.background_color ?? null,
				background_image_path: slide.background_image_path ?? null,
				background_fit: slide.background_fit ?? 'cover',
				background_position: slide.background_position ?? 'center',
				background_overlay_opacity: slide.background_overlay_opacity ?? 42,
				text_color: slide.text_color ?? null,
				font_family: slide.font_family ?? null,
				font_size: slide.font_size ?? null,
				text_align: slide.text_align ?? null,
				padding: slide.padding ?? null
			}))
		};
	}

	let groups = $state<SlideGroup[]>([]);
	let themes = $state<Theme[]>([]);
	let editing = $state<SlideGroup | null>(null);
	let name = $state('');
	let groupMode = $state(false);
	let slides = $state<DraftSlide[]>([createDraftSlide()]);
	let selectedIndex = $state(0);
	let selectedThemeId = $state('');
	let selectedThemeName = $state('');
	let message = $state('');
	let error = $state('');
	let isBusy = $state(false);
	let missingBackgrounds = $state<Record<number, boolean>>({});
	let pendingRemoveSlideIndex = $state<number | null>(null);
	let pendingDeleteThemeId = $state<string | null>(null);
	let pendingDeleteGroupId = $state<string | null>(null);
	let lastSavedSignature = $state('');
	let undoStack = $state<string[]>([]);
	let redoStack = $state<string[]>([]);
	const selectedSlide = $derived(slides[selectedIndex] ?? createDraftSlide());
	const isGroup = $derived(groupMode || slides.length > 1);
	const selectedTheme = $derived(themes.find((theme) => theme.id === selectedThemeId) ?? null);
	const currentSignature = $derived(JSON.stringify({ name, slides, groupMode }));
	const hasUnsavedChanges = $derived(
		lastSavedSignature !== '' && currentSignature !== lastSavedSignature
	);

	onMount(async () => {
		await loadGroups();
		await loadThemes();
		rememberSavedState();
	});

	function rememberSavedState() {
		lastSavedSignature = JSON.stringify({ name, slides, groupMode });
	}

	function editorSnapshot() {
		return JSON.stringify({ name, slides, selectedIndex });
	}

	function restoreEditorSnapshot(snapshot: string) {
		const parsed = JSON.parse(snapshot) as {
			name: string;
			slides: DraftSlide[];
			selectedIndex: number;
		};
		name = parsed.name;
		slides =
			parsed.slides.length > 0
				? parsed.slides.map((slide) => createDraftSlide(slide))
				: [createDraftSlide()];
		selectedIndex = Math.min(Math.max(0, parsed.selectedIndex), slides.length - 1);
		pendingRemoveSlideIndex = null;
	}

	function checkpointEditor() {
		const snapshot = editorSnapshot();
		if (undoStack[undoStack.length - 1] === snapshot) return;
		undoStack = [...undoStack, snapshot].slice(-30);
		redoStack = [];
	}

	function undoEditorChange() {
		const previous = undoStack[undoStack.length - 1];
		if (!previous) return;
		undoStack = undoStack.slice(0, -1);
		redoStack = [...redoStack, editorSnapshot()].slice(-30);
		restoreEditorSnapshot(previous);
		message = 'Undid the last slide edit.';
	}

	function redoEditorChange() {
		const next = redoStack[redoStack.length - 1];
		if (!next) return;
		redoStack = redoStack.slice(0, -1);
		undoStack = [...undoStack, editorSnapshot()].slice(-30);
		restoreEditorSnapshot(next);
		message = 'Redid the slide edit.';
	}

	function resetEditorHistory() {
		undoStack = [];
		redoStack = [];
	}

	async function loadGroups() {
		const api = tryElectron();
		if (!api) {
			error = 'Slides are only available in the desktop app.';
			return;
		}
		try {
			groups = await api.db.slideGroups.list();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not load slide groups.';
		}
	}

	async function loadThemes() {
		const api = tryElectron();
		if (!api) return;
		try {
			themes = (await api.db.themes.list()).sort((a, b) => {
				if (a.is_default !== b.is_default) return b.is_default - a.is_default;
				return a.name.localeCompare(b.name);
			});
			if (selectedThemeId && !themes.some((theme) => theme.id === selectedThemeId)) {
				selectedThemeId = '';
			}
			selectedThemeName = themes.find((theme) => theme.id === selectedThemeId)?.name ?? '';
		} catch {
			// Theme presets are helpful, but slide editing should still work without them.
			themes = [];
		}
	}

	function chooseTheme(themeId: string) {
		selectedThemeId = themeId;
		selectedThemeName = themes.find((theme) => theme.id === selectedThemeId)?.name ?? '';
		pendingDeleteThemeId = null;
	}

	function newSlides(asGroup = false) {
		editing = null;
		groupMode = asGroup;
		name = asGroup ? 'Announcements' : '';
		slides = [createDraftSlide()];
		selectedIndex = 0;
		selectedThemeId = '';
		selectedThemeName = '';
		pendingRemoveSlideIndex = null;
		pendingDeleteGroupId = null;
		missingBackgrounds = {};
		message = '';
		error = '';
		rememberSavedState();
		resetEditorHistory();
	}

	function loadGroup(group: SlideGroup) {
		editing = group;
		groupMode = group.slides.length > 1;
		pendingDeleteGroupId = null;
		name = group.name;
		slides = group.slides.map((slide) => ({
			...createDraftSlide({
				title: slide.title ?? '',
				body: slide.body ?? '',
				background_color: slide.background_color ?? '#151217',
				background_image_path: slide.background_image_path,
				background_fit: slide.background_fit ?? 'cover',
				background_position: slide.background_position ?? 'center',
				background_overlay_opacity: slide.background_overlay_opacity ?? 42,
				text_color: slide.text_color ?? '#faf7f2',
				font_family: slide.font_family ?? 'Inter, Segoe UI, system-ui, sans-serif',
				font_size: slide.font_size ?? '3rem',
				text_align: slide.text_align ?? 'center',
				padding: slide.padding ?? '72px 88px'
			})
		}));
		if (slides.length === 0) {
			slides = [createDraftSlide()];
		}
		selectedIndex = 0;
		selectedThemeId = '';
		selectedThemeName = '';
		missingBackgrounds = {};
		pendingRemoveSlideIndex = null;
		message = '';
		error = '';
		rememberSavedState();
		resetEditorHistory();
	}

	function addSlide() {
		checkpointEditor();
		const current = slides[selectedIndex];
		slides = [
			...slides,
			createDraftSlide({
				title: '',
				body: '',
				background_color: current?.background_color ?? '#151217',
				background_image_path: current?.background_image_path ?? null,
				background_fit: current?.background_fit ?? 'cover',
				background_position: current?.background_position ?? 'center',
				background_overlay_opacity: current?.background_overlay_opacity ?? 42,
				text_color: current?.text_color ?? '#faf7f2',
				font_family: current?.font_family ?? 'Inter, Segoe UI, system-ui, sans-serif',
				font_size: current?.font_size ?? '3rem',
				text_align: current?.text_align ?? 'center',
				padding: current?.padding ?? '72px 88px'
			})
		];
		selectedIndex = slides.length - 1;
		pendingRemoveSlideIndex = null;
	}

	function removeSlide() {
		if (slides.length <= 1) return;
		if (pendingRemoveSlideIndex !== selectedIndex) {
			pendingRemoveSlideIndex = selectedIndex;
			message = 'Press Remove slide again to remove the selected slide.';
			return;
		}
		checkpointEditor();
		slides = slides.filter((_, index) => index !== selectedIndex);
		selectedIndex = Math.max(0, selectedIndex - 1);
		pendingRemoveSlideIndex = null;
		message = 'Removed the selected slide.';
	}

	function duplicateSlide() {
		const source = slides[selectedIndex];
		checkpointEditor();
		slides = [
			...slides.slice(0, selectedIndex + 1),
			createDraftSlide({ ...source, title: source.title ? `${source.title} copy` : '' }),
			...slides.slice(selectedIndex + 1)
		];
		selectedIndex += 1;
		pendingRemoveSlideIndex = null;
	}

	function moveSlide(direction: 'left' | 'right') {
		const targetIndex = direction === 'left' ? selectedIndex - 1 : selectedIndex + 1;
		if (targetIndex < 0 || targetIndex >= slides.length) return;
		checkpointEditor();
		const reordered = [...slides];
		const [slide] = reordered.splice(selectedIndex, 1);
		reordered.splice(targetIndex, 0, slide);
		slides = reordered;
		selectedIndex = targetIndex;
		pendingRemoveSlideIndex = null;
	}

	function selectedTextColor(color: string | null | undefined) {
		const light = '#faf7f2';
		const dark = '#201b18';
		return (colorContrast(color, dark) ?? 0) > (colorContrast(color, light) ?? 0) ? dark : light;
	}

	function changeSelectedFontSize(fontSize: string) {
		const slide = slides[selectedIndex];
		if (!slide || slide.font_size === fontSize) return;
		checkpointEditor();
		slide.font_size = fontSize;
	}

	function buildSlideTheme(slide: DraftSlide): Theme {
		return {
			id: 'custom-slide-theme',
			name: 'Custom slide background',
			type: 'sermon',
			background_color: slide.background_color ?? '#151217',
			background_image_path: slide.background_image_path ?? null,
			background_fit: slide.background_fit ?? 'cover',
			background_position: slide.background_position ?? 'center',
			background_overlay_opacity: slide.background_overlay_opacity ?? 42,
			text_color:
				slide.text_color ??
				selectedTextColor(slide.background_image_path ? '#151217' : slide.background_color),
			font_family: slide.font_family ?? 'Inter, Segoe UI, system-ui, sans-serif',
			font_size: slide.font_size ?? '3rem',
			text_align: slide.text_align ?? 'center',
			padding: slide.padding ?? '72px 88px',
			is_default: 0,
			created_at: 0
		};
	}

	function applyThemeToSelectedSlide() {
		const theme = themes.find((entry) => entry.id === selectedThemeId);
		if (!theme) return;
		checkpointEditor();
		slides[selectedIndex] = {
			...selectedSlide,
			background_color: theme.background_color ?? selectedSlide.background_color,
			background_image_path: theme.background_image_path ?? selectedSlide.background_image_path,
			background_fit: theme.background_fit ?? selectedSlide.background_fit,
			background_position: theme.background_position ?? selectedSlide.background_position,
			background_overlay_opacity:
				theme.background_overlay_opacity ?? selectedSlide.background_overlay_opacity,
			text_color: theme.text_color ?? selectedSlide.text_color,
			font_family: theme.font_family ?? selectedSlide.font_family,
			font_size: theme.font_size ?? selectedSlide.font_size,
			text_align: theme.text_align ?? selectedSlide.text_align,
			padding: theme.padding ?? selectedSlide.padding
		};
		message = `Applied ${theme.name} to the selected slide.`;
	}

	async function saveSelectedStyleAsTheme() {
		const api = tryElectron();
		error = '';
		message = '';
		if (!api) {
			error = 'Run the desktop app to save style presets.';
			return;
		}
		const presetName = `${name.trim() || 'Slide'} style`;
		try {
			const created = await api.db.themes.create({
				name: presetName,
				type: 'sermon',
				background_color: selectedSlide.background_color ?? '#151217',
				background_image_path: selectedSlide.background_image_path ?? null,
				background_fit: selectedSlide.background_fit ?? 'cover',
				background_position: selectedSlide.background_position ?? 'center',
				background_overlay_opacity: selectedSlide.background_overlay_opacity ?? 42,
				text_color: selectedSlide.text_color ?? '#faf7f2',
				font_family: selectedSlide.font_family ?? 'Inter, Segoe UI, system-ui, sans-serif',
				font_size: selectedSlide.font_size ?? '3rem',
				text_align: selectedSlide.text_align ?? 'center',
				padding: selectedSlide.padding ?? '72px 88px'
			});
			await loadThemes();
			selectedThemeId = created.id;
			selectedThemeName = created.name;
			message = `Saved ${created.name} as a style preset.`;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not save that style preset.';
		}
	}

	async function renameSelectedTheme() {
		const api = tryElectron();
		error = '';
		message = '';
		if (!api || !selectedTheme) return;
		const cleanName = selectedThemeName.trim();
		if (!cleanName) {
			error = 'Preset name is required.';
			return;
		}
		try {
			const updated = await api.db.themes.update(selectedTheme.id, { name: cleanName });
			await loadThemes();
			selectedThemeId = updated.id;
			selectedThemeName = updated.name;
			message = `Renamed preset to ${updated.name}.`;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not rename that preset.';
		}
	}

	async function duplicateSelectedTheme() {
		const api = tryElectron();
		error = '';
		message = '';
		if (!api || !selectedTheme) return;
		try {
			const created = await api.db.themes.create({
				...selectedTheme,
				id: undefined,
				name: `${selectedTheme.name} copy`,
				is_default: 0,
				created_at: undefined
			});
			await loadThemes();
			selectedThemeId = created.id;
			selectedThemeName = created.name;
			message = `Duplicated ${selectedTheme.name}.`;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not duplicate that preset.';
		}
	}

	async function makeSelectedThemeDefault() {
		const api = tryElectron();
		error = '';
		message = '';
		if (!api || !selectedTheme) return;
		try {
			const updated = await api.db.themes.update(selectedTheme.id, { is_default: 1 });
			await loadThemes();
			selectedThemeId = updated.id;
			selectedThemeName = updated.name;
			message = `${updated.name} is now the default style preset.`;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not set the default preset.';
		}
	}

	async function deleteSelectedTheme() {
		const api = tryElectron();
		error = '';
		message = '';
		if (!api || !selectedTheme) return;
		if (pendingDeleteThemeId !== selectedTheme.id) {
			pendingDeleteThemeId = selectedTheme.id;
			message = 'Press Delete preset again to remove this style preset.';
			return;
		}
		try {
			const deletedName = selectedTheme.name;
			await api.db.themes.delete(selectedTheme.id);
			selectedThemeId = '';
			selectedThemeName = '';
			pendingDeleteThemeId = null;
			await loadThemes();
			message = `Deleted ${deletedName}.`;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not delete that preset.';
		}
	}

	async function exportDesignAssets() {
		const api = tryElectron();
		error = '';
		message = '';
		if (!api) {
			error = 'Run the desktop app to export design assets.';
			return;
		}
		try {
			const result = await api.ops.exportDesignAssets();
			message = result.message;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not export design assets.';
		}
	}

	async function importDesignAssets() {
		const api = tryElectron();
		error = '';
		message = '';
		if (!api) {
			error = 'Run the desktop app to import design assets.';
			return;
		}
		try {
			const result = await api.ops.importDesignAssets();
			message = result.message;
			await loadGroups();
			await loadThemes();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not import design assets.';
		}
	}

	async function chooseBackgroundImage() {
		const api = tryElectron();
		error = '';
		message = '';
		if (!api) {
			error = 'Run the desktop app to choose a background image.';
			return;
		}
		const filePath = await api.media.pickFile({
			filters: [
				{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg'] },
				{ name: 'All Files', extensions: ['*'] }
			]
		});
		if (!filePath) return;
		checkpointEditor();
		slides[selectedIndex].background_image_path = filePath;
		missingBackgrounds[selectedIndex] = false;
		message = `Background set to ${basenameFromPath(filePath)}.`;
	}

	function clearBackgroundImage() {
		checkpointEditor();
		slides[selectedIndex].background_image_path = null;
		missingBackgrounds[selectedIndex] = false;
	}

	function backgroundImageName(filePath: string | null) {
		return filePath ? basenameFromPath(filePath) : '';
	}

	function copySelectedBackgroundToAllSlides() {
		const source = slides[selectedIndex];
		checkpointEditor();
		slides = slides.map((slide) => ({
			...slide,
			background_color: source.background_color,
			background_image_path: source.background_image_path,
			background_fit: source.background_fit,
			background_position: source.background_position,
			background_overlay_opacity: source.background_overlay_opacity
		}));
		message = 'Applied this background to all slides in the group.';
	}

	function copySelectedTextStyleToAllSlides() {
		const source = selectedSlide;
		checkpointEditor();
		slides = slides.map((slide) => ({
			...slide,
			text_color: source.text_color,
			font_family: source.font_family,
			font_size: source.font_size,
			text_align: source.text_align,
			padding: source.padding
		}));
		message = 'Applied this text style to all slides in the group.';
	}

	async function repairBackgroundImage() {
		const api = tryElectron();
		error = '';
		message = '';
		if (!api) {
			error = 'Run the desktop app to relink slide backgrounds.';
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
			checkpointEditor();
			slides[selectedIndex].background_image_path = filePath;
			missingBackgrounds[selectedIndex] = false;
			message = `Background relinked to ${basenameFromPath(filePath)}. Save to keep it.`;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not relink that background image.';
		}
	}

	async function checkSelectedBackground() {
		const api = tryElectron();
		error = '';
		message = '';
		const filePath = slides[selectedIndex].background_image_path;
		if (!filePath) return;
		if (!api) {
			error = 'Run the desktop app to verify slide backgrounds.';
			return;
		}
		try {
			const result = await api.db.slideGroups.verifyBackground(filePath);
			missingBackgrounds[selectedIndex] = !result.exists;
			message = result.exists ? 'Background image found.' : 'Background image is missing.';
		} catch {
			missingBackgrounds[selectedIndex] = true;
			message = 'Background image is missing.';
		}
	}

	async function saveGroup() {
		if (isBusy) return null;
		const api = tryElectron();
		error = '';
		message = '';
		if (!api) {
			error = 'Run the desktop app to save slides.';
			return null;
		}
		if (isGroup && !name.trim()) {
			error = 'Slide group name is required.';
			return null;
		}
		isBusy = true;
		try {
			const payload = slideGroupPayload();
			editing = editing
				? await api.db.slideGroups.update(editing.id, payload)
				: await api.db.slideGroups.create(payload);
			await loadGroups();
			slides = editing.slides.map((slide) =>
				createDraftSlide({
					title: slide.title ?? '',
					body: slide.body ?? '',
					background_color: slide.background_color ?? '#151217',
					background_image_path: slide.background_image_path,
					background_fit: slide.background_fit ?? 'cover',
					background_position: slide.background_position ?? 'center',
					background_overlay_opacity: slide.background_overlay_opacity ?? 42,
					text_color: slide.text_color ?? '#faf7f2',
					font_family: slide.font_family ?? 'Inter, Segoe UI, system-ui, sans-serif',
					font_size: slide.font_size ?? '3rem',
					text_align: slide.text_align ?? 'center',
					padding: slide.padding ?? '72px 88px'
				})
			);
			rememberSavedState();
			resetEditorHistory();
			message = `Saved ${editing.name}.`;
			return editing;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not save that slide group.';
			return null;
		} finally {
			isBusy = false;
		}
	}

	async function addToService(selectedOnly = false) {
		if (isBusy) return;
		error = '';
		message = '';
		if (!serviceStore.currentService) {
			error = 'Open or create a service before adding slides.';
			return;
		}
		const savedGroup = editing && !hasUnsavedChanges ? editing : await saveGroup();
		if (!savedGroup) return;
		isBusy = true;
		try {
			if (selectedOnly) {
				await serviceStore.addSlideToService(savedGroup, selectedIndex);
			} else {
				await serviceStore.addSlideGroupToService(savedGroup);
			}
			message = `Added ${selectedOnly ? 'the selected slide' : savedGroup.name} to the current service.`;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not add those slides to the service.';
		} finally {
			isBusy = false;
		}
	}

	async function deleteGroup() {
		const api = tryElectron();
		if (!api || !editing || isBusy || pendingDeleteGroupId !== editing.id) return;
		isBusy = true;
		error = '';
		const deleted = editing;
		try {
			await api.db.slideGroups.delete(deleted.id);
			groups = groups.filter((group) => group.id !== deleted.id);
			newSlides();
			message = `Deleted ${deleted.name} from the slide library.`;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not delete those slides.';
		} finally {
			isBusy = false;
		}
	}

	const previewSlide = $derived<Slide>({
		type: 'text',
		title: selectedSlide.title || name,
		body: [selectedSlide.title, selectedSlide.body].filter(Boolean).join('\n\n'),
		theme: buildSlideTheme(selectedSlide)
	});

	const selectedSlideContrast = $derived(
		selectedSlide.background_image_path
			? null
			: colorContrast(selectedSlide.text_color, selectedSlide.background_color)
	);
</script>

<div class="flex h-full min-h-0 flex-col">
	<ToastRelay {error} {message} />

	<header class="ds-page-header">
		<div class="min-w-0 flex-1">
			<div class="flex flex-wrap items-center gap-2.5">
				<h2 class="text-headline font-bold tracking-tight text-ink">Slides</h2>
				{#if hasUnsavedChanges}
					<span class="ds-pill tone-ready">Unsaved changes</span>
				{:else if editing}
					<span class="ds-pill tone-primary">
						{editing.slides.length === 1 ? 'Single slide' : `${editing.slides.length} slides`}
					</span>
				{/if}
			</div>
			<p class="mt-0.5 text-label text-ink-muted">
				Create individual slides or keep related slides in a group.
			</p>
		</div>
		<div class="flex flex-wrap gap-2">
			<Button
				variant="neutral"
				onclick={undoEditorChange}
				disabled={isBusy || undoStack.length === 0}
			>
				<Icon name="undo" size={14} />
				Undo
			</Button>
			<Button
				variant="neutral"
				onclick={redoEditorChange}
				disabled={isBusy || redoStack.length === 0}
			>
				<Icon name="redo" size={14} />
				Redo
			</Button>
			<Button variant="neutral" onclick={() => newSlides()} disabled={isBusy}>
				<Icon name="plus" size={14} />
				New slide
			</Button>
			<Button variant="neutral" onclick={() => newSlides(true)} disabled={isBusy}>
				<Icon name="layers" size={14} />
				New group
			</Button>
			<Button variant="neutral" onclick={exportDesignAssets} disabled={isBusy}>
				<Icon name="download" size={14} />
				Export designs
			</Button>
			<Button variant="neutral" onclick={importDesignAssets} disabled={isBusy}>
				<Icon name="upload" size={14} />
				Import designs
			</Button>
			<SdkButton
				class="ds-btn-primary aria-disabled:cursor-not-allowed aria-disabled:opacity-45"
				onclick={saveGroup}
				disabled={isBusy}
				focusableWhenDisabled
				pendingAnnouncement="Saving slides"
			>
				<Icon name="check" size={14} />
				{isBusy ? 'Working…' : isGroup ? 'Save group' : 'Save slide'}
			</SdkButton>
			{#if editing}
				<Button
					variant="danger"
					onclick={() => (pendingDeleteGroupId = editing!.id)}
					disabled={isBusy}
				>
					<Icon name="trash" size={14} />
					{isGroup ? 'Delete group' : 'Delete slide'}
				</Button>
			{/if}
			<Button
				variant="neutral"
				onclick={() => addToService()}
				disabled={isBusy || !serviceStore.currentService}
			>
				<Icon name="chevron-right" size={14} />
				Add to service
			</Button>
			{#if isGroup}
				<Button
					variant="neutral"
					onclick={() => addToService(true)}
					disabled={isBusy || !serviceStore.currentService}
				>
					Add selected slide to service
				</Button>
			{/if}
		</div>
	</header>

	{#if editing && pendingDeleteGroupId === editing.id}
		<div role="alert" class="ds-confirm-bar">
			<p class="min-w-0 flex-1 text-body text-ink">
				Delete “{editing.name}” from the library? Copies already added to services will remain.
			</p>
			<Button variant="danger" size="sm" onclick={deleteGroup} disabled={isBusy}>
				Confirm delete
			</Button>
			<Button
				variant="neutral"
				size="sm"
				onclick={() => (pendingDeleteGroupId = null)}
				disabled={isBusy}
			>
				Cancel delete
			</Button>
		</div>
	{/if}

	<div
		class="ds-editor-layout ds-editor-with-preview"
		style="--editor-columns: 244px minmax(0, 1fr) 340px;"
	>
		<aside data-editor-library class="min-w-0 overflow-auto border-r border-border bg-surface p-3">
			{#each groups as group (group.id)}
				<button
					type="button"
					class="mb-2 block w-full rounded-md border px-3 py-2 text-left text-body transition-colors {editing?.id ===
					group.id
						? 'border-l-2 border-primary/45 border-l-primary bg-primary-soft font-medium text-ink'
						: 'border-transparent hover:bg-surface-raised'}"
					onclick={() => loadGroup(group)}
					disabled={isBusy}
					aria-pressed={editing?.id === group.id}
				>
					<strong class="block truncate font-semibold text-ink">{group.name}</strong>
					<span class="mt-0.5 block text-label text-ink-muted">
						{group.slides.length === 1
							? 'Individual slide'
							: `${group.slides.length} slides · Group`}
					</span>
				</button>
			{:else}
				<div class="ds-empty-state text-left">
					<h3>No slides saved</h3>
					<p>Create an individual slide or a group, then add it to the current service.</p>
				</div>
			{/each}
		</aside>

		<fieldset
			class="flex min-h-0 min-w-0 flex-col gap-4 overflow-y-auto p-4 sm:p-5"
			disabled={isBusy}
		>
			<legend class="sr-only">Slide editor</legend>
			{#if isGroup}
				<label class="ds-field min-w-0">
					<span>Group name</span>
					<input bind:value={name} class="min-w-0" />
				</label>
			{/if}

			<div class="flex flex-wrap items-center gap-2">
				{#each slides as slide, index (index)}
					<button
						type="button"
						title={slide.title || `Slide ${index + 1}`}
						class="rounded-md border px-3 py-1.5 text-label font-semibold transition-colors {selectedIndex ===
						index
							? 'border-primary bg-primary-soft text-ink'
							: 'border-border bg-surface-raised text-ink-muted hover:text-ink'}"
						onclick={() => {
							selectedIndex = index;
							pendingRemoveSlideIndex = null;
						}}
					>
						Slide {index + 1}
					</button>
				{/each}
				<Button variant="neutral" size="sm" onclick={addSlide}>
					<Icon name="plus" size={14} />
					Add slide
				</Button>
				<Button variant="neutral" size="sm" onclick={duplicateSlide}>
					<Icon name="copy" size={14} />
					Duplicate slide
				</Button>
				<Button
					variant="neutral"
					size="sm"
					onclick={() => moveSlide('left')}
					disabled={selectedIndex === 0}
				>
					<Icon name="arrow-left" size={14} />
					Move left
				</Button>
				<Button
					variant="neutral"
					size="sm"
					onclick={() => moveSlide('right')}
					disabled={selectedIndex === slides.length - 1}
				>
					Move right
					<Icon name="arrow-right" size={14} />
				</Button>
				<Button
					variant={pendingRemoveSlideIndex === selectedIndex ? 'danger' : 'neutral'}
					size="sm"
					onclick={removeSlide}
					disabled={slides.length <= 1}
				>
					<Icon name="trash" size={14} />
					{pendingRemoveSlideIndex === selectedIndex ? 'Confirm remove' : 'Remove slide'}
				</Button>
			</div>

			<section class="ds-card flex flex-col gap-3 p-4">
				<label class="ds-field min-w-0">
					<span>Title</span>
					<input bind:value={slides[selectedIndex].title} class="min-w-0" />
				</label>
				<label class="ds-field min-w-0">
					<span>Body</span>
					<textarea class="min-h-[200px] min-w-0" bind:value={slides[selectedIndex].body}
					></textarea>
				</label>
			</section>

			<div class="ds-card p-4">
				<div class="mb-3 flex flex-wrap items-center justify-between gap-3">
					<div class="min-w-0">
						<h3 class="text-title font-semibold text-ink">Slide background</h3>
						<p class="text-label text-ink-muted">Set a color or choose your own image.</p>
					</div>
					<div class="flex flex-wrap gap-2">
						<Button variant="neutral" size="sm" onclick={copySelectedBackgroundToAllSlides}>
							Apply to all
						</Button>
						<Button variant="neutral" size="sm" onclick={chooseBackgroundImage}>
							<Icon name="image" size={14} />
							Choose image
						</Button>
						<Button
							variant="neutral"
							size="sm"
							onclick={clearBackgroundImage}
							disabled={!slides[selectedIndex].background_image_path}
						>
							Clear image
						</Button>
					</div>
				</div>
				<div class="grid gap-3 xl:grid-cols-[minmax(0,1fr)_160px]">
					<div class="flex flex-wrap gap-2">
						{#each BACKGROUND_PRESETS as preset (preset.color)}
							<button
								type="button"
								class="flex min-h-11 items-center gap-2 rounded-md border px-3 py-2 text-label text-ink transition-colors hover:bg-surface-raised {slides[
									selectedIndex
								].background_color === preset.color
									? 'border-primary bg-primary-soft font-medium'
									: 'border-border bg-bg'}"
								onclick={() => (slides[selectedIndex].background_color = preset.color)}
							>
								<span
									class="h-5 w-5 rounded-sm border border-border"
									style="background: {preset.color};"
								></span>
								{preset.label}
							</button>
						{/each}
					</div>
					<label class="ds-field min-w-0">
						<span>Custom color</span>
						<input type="color" bind:value={slides[selectedIndex].background_color} />
					</label>
				</div>
				{#if slides[selectedIndex].background_image_path}
					<div class="mt-3 grid gap-3 sm:grid-cols-3">
						<label class="ds-field min-w-0">
							<span>Image fit</span>
							<select bind:value={slides[selectedIndex].background_fit} class="min-w-0">
								{#each BACKGROUND_FITS as fit (fit.value)}
									<option value={fit.value}>{fit.label}</option>
								{/each}
							</select>
						</label>
						<label class="ds-field min-w-0">
							<span>Image position</span>
							<select bind:value={slides[selectedIndex].background_position} class="min-w-0">
								{#each BACKGROUND_POSITIONS as position (position.value)}
									<option value={position.value}>{position.label}</option>
								{/each}
							</select>
						</label>
						<label class="ds-field min-w-0">
							<span>Dark overlay ({slides[selectedIndex].background_overlay_opacity}%)</span>
							<input
								type="range"
								min="0"
								max="80"
								step="5"
								class="min-w-0"
								bind:value={slides[selectedIndex].background_overlay_opacity}
							/>
						</label>
					</div>
					<p class="mt-3 truncate rounded-md bg-bg px-3 py-2 text-label text-ink-muted">
						Image: {backgroundImageName(slides[selectedIndex].background_image_path)}
					</p>
					<div class="mt-3 flex flex-wrap gap-2">
						<Button variant="neutral" size="sm" onclick={checkSelectedBackground}>
							Verify image
						</Button>
						<Button
							variant={missingBackgrounds[selectedIndex] ? 'primary' : 'neutral'}
							size="sm"
							onclick={repairBackgroundImage}
						>
							Find file
						</Button>
					</div>
					{#if missingBackgrounds[selectedIndex]}
						<p class="mt-3 rounded-md bg-danger-soft px-3 py-2 text-label text-danger">
							This background file is missing. Use Find file, then save the group.
						</p>
					{/if}
				{/if}
			</div>
			<div class="ds-card p-4">
				<div class="mb-3 flex flex-wrap items-center justify-between gap-3">
					<h3 class="text-title font-semibold text-ink">Slide text</h3>
					<div class="flex flex-wrap gap-2">
						<Button variant="neutral" size="sm" onclick={copySelectedTextStyleToAllSlides}>
							Apply to all slides
						</Button>
						<Button variant="neutral" size="sm" onclick={saveSelectedStyleAsTheme}>
							Save style preset
						</Button>
					</div>
				</div>
				{#if themes.length > 0}
					<div class="mb-3 rounded-md border border-border bg-bg p-3">
						<div class="grid grid-cols-1 items-end gap-2 xl:grid-cols-[minmax(0,1fr)_auto]">
							<label class="ds-field min-w-0">
								<span>Style preset</span>
								<select
									class="min-w-0"
									value={selectedThemeId}
									onchange={(event) => chooseTheme(event.currentTarget.value)}
								>
									<option value="">Choose preset</option>
									{#each themes as theme (theme.id)}
										<option value={theme.id}>
											{theme.name}{theme.is_default === 1 ? ' (default)' : ''}
										</option>
									{/each}
								</select>
							</label>
							<Button
								variant="neutral"
								size="sm"
								onclick={applyThemeToSelectedSlide}
								disabled={!selectedTheme}
							>
								Apply preset
							</Button>
						</div>
						<details class="mt-3 border-t border-border pt-2">
							<summary class="cursor-pointer text-label font-semibold text-ink">
								Manage presets
							</summary>
							<label class="ds-field mt-3 min-w-0">
								<span>Preset name</span>
								<input bind:value={selectedThemeName} disabled={!selectedTheme} class="min-w-0" />
							</label>
							<div class="mt-2 flex flex-wrap gap-2">
								<Button
									variant="neutral"
									size="sm"
									onclick={renameSelectedTheme}
									disabled={!selectedTheme}
								>
									Rename
								</Button>
								<Button
									variant="neutral"
									size="sm"
									onclick={duplicateSelectedTheme}
									disabled={!selectedTheme}
								>
									Duplicate
								</Button>
								<Button
									variant="neutral"
									size="sm"
									onclick={makeSelectedThemeDefault}
									disabled={!selectedTheme || selectedTheme.is_default === 1}
								>
									Set default
								</Button>
								<Button
									variant={pendingDeleteThemeId === selectedTheme?.id ? 'danger' : 'neutral'}
									size="sm"
									onclick={deleteSelectedTheme}
									disabled={!selectedTheme}
								>
									{pendingDeleteThemeId === selectedTheme?.id ? 'Confirm delete' : 'Delete preset'}
								</Button>
							</div>
						</details>
					</div>
				{/if}
				<div class="grid items-start gap-3 lg:grid-cols-2">
					<div class="grid min-w-0 gap-3">
						<label class="ds-field min-w-0">
							<span>Font</span>
							<select bind:value={slides[selectedIndex].font_family} class="min-w-0">
								{#each FONT_OPTIONS as font (font.value)}
									<option value={font.value}>{font.label}</option>
								{/each}
							</select>
						</label>
						<label class="ds-field min-w-0">
							<span>Text position</span>
							<select bind:value={slides[selectedIndex].padding} class="min-w-0">
								{#if slides[selectedIndex].padding && !standardSlidePositions.some((position) => position.value === slides[selectedIndex].padding)}
									<option value={slides[selectedIndex].padding}>Custom margins</option>
								{/if}
								{#each standardSlidePositions as padding (padding.value)}
									<option value={padding.value}>{padding.label}</option>
								{/each}
							</select>
						</label>
					</div>
					<SlideTextSizeControl
						value={slides[selectedIndex].font_size}
						onchange={changeSelectedFontSize}
					/>
				</div>
				<div class="mt-3">
					<SlideAlignmentControl
						value={slides[selectedIndex].text_align}
						onchange={(alignment) => (slides[selectedIndex].text_align = alignment)}
					/>
				</div>
				<div class="mt-3 flex flex-wrap items-end gap-2">
					<label class="ds-field min-w-0">
						<span>Custom text color</span>
						<input type="color" bind:value={slides[selectedIndex].text_color} />
					</label>
					{#each TEXT_COLOR_PRESETS as color (color.value)}
						<button
							type="button"
							class="flex min-h-11 items-center gap-2 rounded-md border px-3 py-2 text-label text-ink transition-colors hover:bg-surface-raised {slides[
								selectedIndex
							].text_color === color.value
								? 'border-primary bg-primary-soft font-medium'
								: 'border-border bg-bg'}"
							aria-pressed={slides[selectedIndex].text_color === color.value}
							onclick={() => (slides[selectedIndex].text_color = color.value)}
						>
							<span
								class="h-5 w-5 rounded-sm border border-border"
								style="background: {color.value};"
							></span>
							{color.label}
						</button>
					{/each}
				</div>
			</div>
		</fieldset>

		<aside
			data-editor-preview
			class="min-h-0 min-w-0 overflow-y-auto border-l border-border bg-surface p-4"
		>
			<div class="mb-3 flex items-center justify-between gap-2">
				<h3 class="text-title font-bold text-ink">Preview</h3>
				{#if selectedSlideContrast !== null}
					<span
						class="ds-pill tabular-nums {selectedSlideContrast >= 4.5
							? 'tone-ready'
							: 'tone-danger'}"
						title="Contrast between text color and background color"
					>
						{selectedSlideContrast >= 4.5 ? 'Readable' : 'Low contrast'} ({selectedSlideContrast.toFixed(
							1
						)}:1)
					</span>
				{/if}
			</div>
			<PreviewFrame slide={previewSlide} variant="selected" label="" showTextFit />
		</aside>
	</div>
</div>
