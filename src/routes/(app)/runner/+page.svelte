<script lang="ts">
	import { onMount } from 'svelte';
	import { beforeNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { tryElectron } from '#lib/electron.ts';
	import { serviceStore, songSectionLabels } from '#lib/stores/service.svelte.ts';
	import { parseArrangement } from '#lib/utils/slides.ts';
	import { outputStore } from '#lib/output/state.svelte.ts';
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import ServiceRow from '#lib/components/ServiceRow.svelte';
	import SlideTile from '#lib/components/SlideTile.svelte';
	import PreviewFrame from '#lib/components/PreviewFrame.svelte';
	import PresenterNotes from '#lib/components/PresenterNotes.svelte';
	import ServiceSlideEditor from '#lib/components/ServiceSlideEditor.svelte';
	import SongArrangement from '#lib/components/SongArrangement.svelte';
	import ToastRelay from '#lib/components/ToastRelay.svelte';
	import type { MediaItem, ServiceItem, Slide, SlideGroup, Song } from '#lib/types.ts';

	let songs = $state<Song[]>([]);
	let slideGroups = $state<SlideGroup[]>([]);
	let mediaItems = $state<MediaItem[]>([]);
	let showAddPanel = $state(false);
	let addDialog: HTMLDialogElement | undefined;
	let addCategory = $state<'slides' | 'songs' | 'media'>('slides');
	let isLoadingLibrary = $state(false);
	let isAddingItem = $state(false);
	let librarySearch = $state('');
	let insertPosition = $state<'end' | 'after'>('end');
	let operatorError = $state('');
	let operatorNotice = $state('');
	let pendingRemoveItemId = $state<string | null>(null);
	let editingTitleItemId = $state<string | null>(null);
	let editingTitle = $state('');
	let lastRemovedItem = $state<ServiceItem | null>(null);
	let lastServiceOrderBeforeMove = $state<string[] | null>(null);
	let shortcutDialog: HTMLDialogElement | undefined;
	let singleKeyShortcuts = $state(true);
	let showPresenterNotes = $state(false);
	let stageOpen = $state(false);

	const toStageText = (slide: Slide | null) =>
		slide
			? {
					title: slide.title,
					body: slide.body,
					reference: slide.reference,
					sectionLabel: slide.sectionLabel
				}
			: null;

	// Keep the stage display in step with the cue position (live or rehearsal).
	$effect(() => {
		if (!stageOpen) return;
		const payload = {
			current: toStageText(serviceStore.currentLiveSlide),
			next: toStageText(serviceStore.nextSlide),
			serviceName: serviceStore.currentService?.name ?? ''
		};
		void tryElectron()
			?.stage.publish(payload)
			.catch(() => {});
	});

	async function toggleStage() {
		const api = tryElectron();
		if (!api) return;
		await runOperatorAction(async () => {
			if (stageOpen) await api.stage.close();
			else await api.stage.open();
			stageOpen = await api.stage.isOpen();
		}, 'Could not change the stage display.');
	}
	let pendingClosedOutputAction = $state<'go-live' | 'next' | 'previous' | null>(null);
	let servicePaneWidth = $state(320);
	let servicePaneResizeStart = $state<{ x: number; width: number } | null>(null);
	let isSeparatingSlides = $state(false);
	let editingSlide = $state<{ itemId: string; index: number; slide: Slide } | null>(null);

	const SERVICE_PANE_WIDTH_KEY = 'praisedeck.runner.servicePaneWidth';
	const SINGLE_KEY_SHORTCUTS_KEY = 'praisedeck:runner-single-key-shortcuts';
	const MIN_SERVICE_PANE_WIDTH = 280;
	const MAX_SERVICE_PANE_WIDTH = 460;
	const runnerShortcuts = [
		{
			keys: ['arrowright', ' '],
			label: 'Right arrow or Space',
			name: 'Next slide',
			run: handleNext
		},
		{ keys: ['arrowleft'], label: 'Left arrow', name: 'Previous slide', run: handlePrevious },
		{ keys: ['h'], label: 'H', name: 'Hide output', run: handleHide },
		{ keys: ['b'], label: 'B', name: 'Blank output', run: handleBlank },
		{ keys: ['f'], label: 'F', name: 'Freeze or unfreeze output', run: handleFreeze },
		{ keys: ['c'], label: 'C', name: 'Clear live output', run: handleClearLive },
		{ keys: ['?'], label: '?', name: 'Show shortcuts', run: openShortcuts }
	];

	beforeNavigate((navigation) => {
		if (!editingSlide || navigation.willUnload) return;
		navigation.cancel();
		operatorNotice = 'Save or cancel the slide edit before leaving the runner.';
	});

	onMount(() => {
		try {
			const storedPaneWidth = Number(localStorage.getItem(SERVICE_PANE_WIDTH_KEY));
			if (Number.isFinite(storedPaneWidth)) {
				servicePaneWidth = clampServicePaneWidth(storedPaneWidth);
			}
			singleKeyShortcuts = localStorage.getItem(SINGLE_KEY_SHORTCUTS_KEY) !== 'off';
		} catch {
			// Use the default preferences when device storage is unavailable.
		}

		const api = tryElectron();
		if (!api) return;
		void outputStore.init();
		let active = true;
		let receivedStagePush = false;
		const offStage = api.stage.onStateChange((open) => {
			receivedStagePush = true;
			stageOpen = open;
		});
		void api.stage
			.isOpen()
			.then((open) => {
				if (active && !receivedStagePush) stageOpen = open;
			})
			.catch(() => {});
		return () => {
			active = false;
			offStage();
		};
	});

	function openShortcuts() {
		shortcutDialog?.showModal();
	}

	function setSingleKeyShortcuts(event: Event & { currentTarget: HTMLInputElement }) {
		singleKeyShortcuts = event.currentTarget.checked;
		try {
			localStorage.setItem(SINGLE_KEY_SHORTCUTS_KEY, singleKeyShortcuts ? 'on' : 'off');
		} catch {
			// The shortcut preference still applies for the current view.
		}
	}

	function handleRunnerKeydown(event: KeyboardEvent) {
		if (!hasService || editingSlide || showAddPanel || shortcutDialog?.open) return;
		if (event.defaultPrevented || event.isComposing || event.repeat) return;
		if (event.ctrlKey || event.metaKey || event.altKey || (event.shiftKey && event.key !== '?'))
			return;
		if (!singleKeyShortcuts && event.key.length === 1) return;

		const target = event.target instanceof Element ? event.target : null;
		if (
			target?.closest(
				'input, textarea, select, [data-presenter-notes], [contenteditable]:not([contenteditable="false"])'
			)
		)
			return;
		if (event.key === ' ' && target?.closest('button, summary, a')) return;

		const key = event.key.toLowerCase();
		const shortcut = runnerShortcuts.find((candidate) => candidate.keys.includes(key));
		if (!shortcut) return;
		event.preventDefault();
		void shortcut.run();
	}

	const selectedItem = $derived(serviceStore.selectedItem);
	const selectedSlides = $derived(serviceStore.selectedSlides);
	const editableSlide = $derived(
		(selectedItem?.item_type === 'bible' || selectedItem?.item_type === 'slide_group') &&
			(serviceStore.currentSelectedSlide?.type === 'bible' ||
				serviceStore.currentSelectedSlide?.type === 'text')
	);
	const projectedSlide = $derived(
		outputStore.state.mode === 'freeze'
			? outputStore.state.frozenSlide
			: outputStore.state.currentSlide
	);
	const liveItem = $derived(serviceStore.liveItem);
	const hasService = $derived(serviceStore.currentService !== null);
	const searchQuery = $derived(librarySearch.trim().toLocaleLowerCase());
	const filteredSongs = $derived(
		songs.filter((song) =>
			`${song.title} ${song.author ?? ''} ${song.raw_lyrics}`
				.toLocaleLowerCase()
				.includes(searchQuery)
		)
	);
	const filteredSlideGroups = $derived(
		slideGroups.filter((group) =>
			`${group.name} ${group.slides.map((slide) => `${slide.title ?? ''} ${slide.body ?? ''}`).join(' ')}`
				.toLocaleLowerCase()
				.includes(searchQuery)
		)
	);
	const filteredMedia = $derived(
		mediaItems.filter((media) =>
			`${media.name} ${media.media_type}`.toLocaleLowerCase().includes(searchQuery)
		)
	);
	const insertionOrder = $derived(
		insertPosition === 'after' && selectedItem
			? serviceStore.items.findIndex((item) => item.id === selectedItem.id) + 1
			: undefined
	);

	function guardClosedOutput(action: 'go-live' | 'next' | 'previous') {
		if (serviceStore.rehearsing) return false;
		if (outputStore.state.liveWindowOpen) {
			pendingClosedOutputAction = null;
			return false;
		}
		if (pendingClosedOutputAction === action) {
			pendingClosedOutputAction = null;
			return false;
		}
		pendingClosedOutputAction = action;
		operatorNotice =
			'Output window is closed. Open Output first, or press the same control again to continue.';
		return true;
	}

	function selectItem(itemId: string) {
		if (editingSlide) {
			operatorNotice = 'Save or cancel the slide edit before selecting another item.';
			return;
		}
		pendingRemoveItemId = null;
		serviceStore.selectItem(itemId);
	}

	function selectSlide(index: number) {
		if (editingSlide) {
			operatorNotice = 'Save or cancel the slide edit before selecting another slide.';
			return;
		}
		serviceStore.selectSlide(index);
	}

	function startSlideEdit() {
		const item = selectedItem;
		const slide = serviceStore.currentSelectedSlide;
		if (!item || !slide || !editableSlide) return;
		editingSlide = { itemId: item.id, index: serviceStore.selectedSlideIndex, slide };
		operatorError = '';
		operatorNotice = '';
	}

	async function saveSlideEdit(slide: Slide, applyAppearanceToItem: boolean) {
		if (!editingSlide) return;
		await serviceStore.updateItemSlide(
			editingSlide.itemId,
			editingSlide.index,
			slide,
			applyAppearanceToItem
		);
		editingSlide = null;
		operatorNotice = 'Slide saved in this service. Use Go Live to show the saved version.';
	}

	async function handleGoLive() {
		if (guardClosedOutput('go-live')) return;
		await runOperatorAction(() => serviceStore.goLive(), 'Could not send the selected item live.');
	}

	async function handleNext() {
		if (guardClosedOutput('next')) return;
		await runOperatorAction(() => serviceStore.next(), 'Could not advance to the next slide.');
	}

	async function handlePrevious() {
		if (guardClosedOutput('previous')) return;
		await runOperatorAction(
			() => serviceStore.previous(),
			'Could not go back to the previous slide.'
		);
	}

	async function handleHide() {
		await runOperatorAction(
			() => serviceStore.setOutputMode('hidden'),
			'Could not hide the output.'
		);
	}

	async function handleBlank() {
		await runOperatorAction(
			() => serviceStore.setOutputMode('blank'),
			'Could not blank the output.'
		);
	}

	async function handleFreeze() {
		const nextMode = outputStore.state.mode === 'freeze' ? 'live' : 'freeze';
		await runOperatorAction(
			() => serviceStore.setOutputMode(nextMode),
			'Could not toggle freeze mode.'
		);
	}

	async function handleRehearsal() {
		pendingClosedOutputAction = null;
		await runOperatorAction(
			() => serviceStore.setRehearsal(!serviceStore.rehearsing),
			'Could not change rehearsal mode.'
		);
	}

	async function handleClearLive() {
		await runOperatorAction(() => serviceStore.clearLive(), 'Could not clear live output.');
	}

	async function handleLogo() {
		await runOperatorAction(() => serviceStore.setOutputMode('logo'), 'Could not show the logo.');
	}

	async function handleShow() {
		await runOperatorAction(
			() => serviceStore.setOutputMode('live'),
			'Could not show the live output.'
		);
	}

	async function handleMediaControl(action: 'play' | 'pause' | 'stop') {
		await runOperatorAction(
			() => outputStore.mediaControl(action),
			'Could not control media playback.'
		);
	}

	async function handleMediaSeek(seconds: number) {
		if (!mediaPlayback || !Number.isFinite(seconds)) return;
		await runOperatorAction(
			() => outputStore.mediaControl('seek', clampMediaTime(seconds)),
			'Could not seek media playback.'
		);
	}

	async function handleMediaSkip(deltaSeconds: number) {
		if (!mediaPlayback) return;
		await handleMediaSeek(mediaPlayback.currentTime + deltaSeconds);
	}

	function clampServicePaneWidth(width: number) {
		return Math.min(Math.max(Math.round(width), MIN_SERVICE_PANE_WIDTH), MAX_SERVICE_PANE_WIDTH);
	}

	function persistPaneWidth(width: number) {
		try {
			window.localStorage.setItem(SERVICE_PANE_WIDTH_KEY, String(width));
		} catch {
			// Pane width still applies for this session.
		}
	}

	function startServicePaneResize(event: PointerEvent) {
		servicePaneResizeStart = { x: event.clientX, width: servicePaneWidth };
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
	}

	function resizeServicePane(event: PointerEvent) {
		if (!servicePaneResizeStart) return;
		servicePaneWidth = clampServicePaneWidth(
			servicePaneResizeStart.width + event.clientX - servicePaneResizeStart.x
		);
	}

	function stopServicePaneResize(event: PointerEvent) {
		if (!servicePaneResizeStart) return;
		(event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
		persistPaneWidth(servicePaneWidth);
		servicePaneResizeStart = null;
	}

	function resizeServicePaneWithKeyboard(event: KeyboardEvent) {
		if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home') return;
		event.preventDefault();
		if (event.key === 'Home') {
			servicePaneWidth = 320;
		} else {
			servicePaneWidth = clampServicePaneWidth(
				servicePaneWidth + (event.key === 'ArrowRight' ? 16 : -16)
			);
		}
		persistPaneWidth(servicePaneWidth);
	}

	function attachAddDialog(element: HTMLDialogElement) {
		addDialog = element;
		element.showModal();
		return () => {
			addDialog = undefined;
		};
	}

	async function toggleAddPanel() {
		showAddPanel = !showAddPanel;
		if (!showAddPanel) return;
		librarySearch = '';
		const api = tryElectron();
		if (!api) {
			operatorError = 'Run the desktop app to add library items.';
			return;
		}
		isLoadingLibrary = true;
		await runOperatorAction(async () => {
			try {
				[songs, slideGroups, mediaItems] = await Promise.all([
					api.db.songs.list(),
					api.db.slideGroups.list(),
					api.db.media.list()
				]);
			} finally {
				isLoadingLibrary = false;
			}
		}, 'Could not load the library. Close Add and try again.');
	}

	async function addLibraryItem(action: () => Promise<void>, failureMessage: string) {
		if (isAddingItem) return;
		isAddingItem = true;
		try {
			await runOperatorAction(async () => {
				await action();
				addDialog?.close();
			}, failureMessage);
		} finally {
			isAddingItem = false;
		}
	}

	async function handleAddSong(song: Song) {
		await addLibraryItem(
			() => serviceStore.addSongToService(song, insertionOrder),
			'Could not add that song to the service.'
		);
	}

	async function handleAddSlides(group: SlideGroup, slideIndex?: number) {
		await addLibraryItem(
			() =>
				slideIndex === undefined
					? serviceStore.addSlideGroupToService(group, insertionOrder)
					: serviceStore.addSlideToService(group, slideIndex, insertionOrder),
			'Could not add those slides to the service.'
		);
	}

	async function handleAddLibraryMedia(media: MediaItem) {
		await addLibraryItem(
			() => serviceStore.addMediaToService(media, insertionOrder),
			'Could not add that media to the service.'
		);
	}

	async function handleAddMedia() {
		const sequenceOrder = insertionOrder;
		const api = tryElectron();
		if (!api) {
			operatorError = 'Run the desktop app to add local media files.';
			return;
		}
		await addLibraryItem(async () => {
			const filePath = await api.media.pickFile({ kind: 'media' });
			if (!filePath) return;

			const media = await api.db.media.add(filePath);
			await serviceStore.addMediaToService(media, sequenceOrder);
		}, 'Could not add that media file to the service.');
	}

	async function handleSeparateSlides() {
		const itemId = serviceStore.selectedItemId;
		if (!itemId || isSeparatingSlides) return;
		isSeparatingSlides = true;
		try {
			await runOperatorAction(
				() => serviceStore.separateSlides(itemId),
				'Could not separate these slides.'
			);
		} finally {
			isSeparatingSlides = false;
		}
	}

	function handleMoveUp() {
		if (serviceStore.selectedItemId) {
			lastServiceOrderBeforeMove = serviceStore.items.map((item) => item.id);
			void runOperatorAction(
				() => serviceStore.moveItem(serviceStore.selectedItemId ?? '', 'up'),
				'Could not move that item.'
			);
		}
	}

	function handleMoveDown() {
		if (serviceStore.selectedItemId) {
			lastServiceOrderBeforeMove = serviceStore.items.map((item) => item.id);
			void runOperatorAction(
				() => serviceStore.moveItem(serviceStore.selectedItemId ?? '', 'down'),
				'Could not move that item.'
			);
		}
	}

	async function handleUndoServiceOrder() {
		if (!lastServiceOrderBeforeMove) return;
		const previousOrder = lastServiceOrderBeforeMove;
		await runOperatorAction(async () => {
			await serviceStore.reorderItems(previousOrder);
			lastServiceOrderBeforeMove = null;
			operatorNotice = 'Restored the previous service order.';
		}, 'Could not restore the previous service order.');
	}

	async function handleDuplicateItem() {
		if (!serviceStore.selectedItemId) return;
		await runOperatorAction(async () => {
			const duplicate = await serviceStore.duplicateItem(serviceStore.selectedItemId ?? '');
			if (duplicate) operatorNotice = `Duplicated ${duplicate.snapshot_title ?? 'item'}.`;
		}, 'Could not duplicate that item.');
	}

	function startRenameSelected() {
		const item = serviceStore.selectedItem;
		if (!item) return;
		editingTitleItemId = item.id;
		editingTitle = item.snapshot_title ?? item.song?.title ?? '';
	}

	async function saveArrangement(next: number[] | null) {
		const itemId = serviceStore.selectedItemId;
		if (!itemId) return;
		await runOperatorAction(async () => {
			await serviceStore.setSongArrangement(itemId, next);
			operatorNotice = next ? 'Song order updated for this service.' : 'Song order reset.';
		}, 'Could not change the song order.');
	}

	async function saveSelectedTitle() {
		if (!editingTitleItemId) return;
		await runOperatorAction(async () => {
			const updated = await serviceStore.updateItemTitle(editingTitleItemId ?? '', editingTitle);
			if (updated) operatorNotice = `Renamed to ${updated.snapshot_title}.`;
			editingTitleItemId = null;
			editingTitle = '';
		}, 'Could not rename that item.');
	}

	async function handleDeleteItem() {
		if (!serviceStore.selectedItemId) return;
		if (pendingRemoveItemId !== serviceStore.selectedItemId) {
			pendingRemoveItemId = serviceStore.selectedItemId;
			operatorNotice = 'Press Confirm remove to remove the selected item from this service.';
			return;
		}
		await runOperatorAction(async () => {
			const removedItem = serviceStore.selectedItem;
			const itemTitle = removedItem?.snapshot_title ?? 'item';
			lastRemovedItem = removedItem ? { ...removedItem } : null;
			await serviceStore.removeItem(serviceStore.selectedItemId ?? '');
			pendingRemoveItemId = null;
			operatorNotice = `Removed ${itemTitle} from this service.`;
		}, 'Could not remove that item.');
	}

	async function handleUndoRemove() {
		if (!lastRemovedItem) return;
		await runOperatorAction(async () => {
			const restored = await serviceStore.addItem(
				{
					sequence_order: lastRemovedItem!.sequence_order,
					item_type: lastRemovedItem!.item_type,
					library_song_id: lastRemovedItem!.library_song_id,
					snapshot_title: lastRemovedItem!.snapshot_title,
					snapshot_data: lastRemovedItem!.snapshot_data,
					custom_data: lastRemovedItem!.custom_data,
					theme_id: lastRemovedItem!.theme_id
				},
				lastRemovedItem!.song ?? undefined
			);
			if (restored) {
				lastRemovedItem = null;
				operatorNotice = `Restored ${restored.snapshot_title ?? 'item'} to the service.`;
			}
		}, 'Could not restore that item.');
	}

	async function runOperatorAction(action: () => Promise<unknown>, fallback: string) {
		operatorError = '';
		operatorNotice = '';
		try {
			await action();
		} catch (err) {
			operatorError = err instanceof Error ? err.message : fallback;
		}
	}

	const liveTitle = $derived(liveItem?.snapshot_title ?? liveItem?.song?.title ?? '');
	const outputTarget = $derived(
		outputStore.state.actualDisplayLabel ??
			outputStore.state.targetDisplayLabel ??
			'No display selected'
	);
	const mediaPlayback = $derived(outputStore.state.mediaPlayback);
	const hasLiveMedia = $derived(liveItem?.item_type === 'video' || liveItem?.item_type === 'audio');
	const mediaDuration = $derived(mediaPlayback?.duration ?? 0);
	const mediaCurrentTime = $derived(mediaPlayback?.currentTime ?? 0);
	const canSeekMedia = $derived(mediaDuration > 0);
	const liveSlideCount = $derived(serviceStore.liveSlides.length);
	const liveSlidePosition = $derived(liveItem ? serviceStore.liveSlideIndex + 1 : 0);
	const nextTitle = $derived(
		serviceStore.nextSlide?.title || serviceStore.nextSlide?.body || 'No next slide'
	);
	const outputConfidence = $derived(
		outputStore.state.liveWindowOpen
			? `${outputStore.state.mode.toUpperCase()} · ${outputTarget}`
			: 'OUTPUT CLOSED'
	);
	const mediaStatus = $derived(
		mediaPlayback
			? `${mediaPlayback.playing ? 'Playing' : 'Paused'} ${formatMediaTime(
					mediaCurrentTime
				)} / ${canSeekMedia ? formatMediaTime(mediaDuration) : '--:--'}`
			: 'No live media'
	);

	function clampMediaTime(seconds: number) {
		if (!Number.isFinite(seconds)) return 0;
		return Math.min(Math.max(0, seconds), canSeekMedia ? mediaDuration : seconds);
	}

	function formatMediaTime(seconds: number) {
		if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
		const wholeSeconds = Math.floor(seconds);
		const minutes = Math.floor(wholeSeconds / 60);
		const remainingSeconds = wholeSeconds % 60;
		return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
	}
</script>

<svelte:window onkeydown={handleRunnerKeydown} />

<h2 class="sr-only">Service Runner</h2>

{#if !hasService}
	<div class="ds-empty-state-wrap is-centered">
		<div class="ds-empty-state">
			<h3>No service loaded</h3>
			<p>Open a service or start from a template on the Home screen before running live cues.</p>
			<div class="ds-empty-state-actions">
				<Button variant="primary" onclick={() => goto(resolve(''))}>
					<Icon name="home" size={15} />
					<span>Go to Home</span>
				</Button>
			</div>
		</div>
	</div>
{:else}
	<div class="flex h-full flex-col">
		<ToastRelay
			error={operatorError}
			errorPersistence="persistent"
			errorKey="runner-operator"
			message={operatorNotice}
			messageType="warning"
		/>
		<ToastRelay
			error={mediaPlayback?.error ? `Media: ${mediaPlayback.error}` : ''}
			errorPersistence="persistent"
			errorKey="runner-media"
		/>

		{#if serviceStore.rehearsing}
			<div
				class="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-primary-soft px-4 py-2 text-label font-semibold text-ink"
				role="status"
			>
				<span>Rehearsal mode active: cue changes stay off the live projector.</span>
				<Button size="sm" variant="neutral" onclick={handleRehearsal}>End rehearsal</Button>
			</div>
		{/if}
		<header
			class="runner-action-bar shrink-0 border-b border-border bg-surface-raised px-3 py-2 shadow-(--surface-highlight)"
		>
			<div class="runner-action-group" role="group" aria-label="Slide transport">
				<Button variant="live" onclick={handleGoLive} disabled={!!editingSlide || !selectedItem}>
					<Icon name="play" size={15} />
					<span>Go Live</span>
				</Button>
				<Button variant="neutral" onclick={handlePrevious} disabled={!!editingSlide}>
					<Icon name="arrow-left" size={15} />
					<span>Previous</span>
				</Button>
				<Button variant="neutral" onclick={handleNext} disabled={!!editingSlide}>
					<span>Next</span>
					<Icon name="arrow-right" size={15} />
				</Button>
			</div>
			<div class="runner-action-group" role="group" aria-label="Audience output">
				{#if outputStore.state.mode === 'hidden'}
					<Button variant="neutral" onclick={handleShow}>
						<Icon name="eye" size={15} />
						<span>Show</span>
					</Button>
				{:else}
					<Button variant="neutral" onclick={handleHide}>
						<Icon name="eye-off" size={15} />
						<span>Hide</span>
					</Button>
				{/if}
				<Button
					variant={outputStore.state.mode === 'blank' ? 'primary' : 'neutral'}
					pressed={outputStore.state.mode === 'blank'}
					onclick={handleBlank}
				>
					<Icon name="square" size={14} />
					<span>Blank</span>
				</Button>
				<Button
					variant={outputStore.state.mode === 'freeze' ? 'primary' : 'neutral'}
					pressed={outputStore.state.mode === 'freeze'}
					onclick={handleFreeze}
					title={outputStore.state.mode === 'freeze' ? 'Resume live output' : 'Freeze output'}
				>
					<Icon name="snowflake" size={15} />
					<span>Freeze</span>
				</Button>
				<Button
					variant={outputStore.state.mode === 'logo' ? 'primary' : 'neutral'}
					pressed={outputStore.state.mode === 'logo'}
					onclick={handleLogo}
				>
					<Icon name="sparkles" size={15} />
					<span>Logo</span>
				</Button>
				<Button variant="danger" onclick={handleClearLive}>
					<Icon name="x" size={15} />
					<span>Clear live</span>
				</Button>
			</div>
			<div class="runner-action-group" role="group" aria-label="Operator tools">
				<Button
					variant={serviceStore.rehearsing ? 'primary' : 'neutral'}
					pressed={serviceStore.rehearsing}
					onclick={handleRehearsal}
					title="Step through the service without sending anything to the projector"
				>
					<Icon name="eye" size={15} />
					<span>{serviceStore.rehearsing ? 'End rehearsal' : 'Rehearse'}</span>
				</Button>
				<Button
					disabled={!!editingSlide}
					variant={showPresenterNotes ? 'primary' : 'neutral'}
					pressed={showPresenterNotes}
					onclick={() => (showPresenterNotes = !showPresenterNotes)}
				>
					<Icon name="file-text" size={15} />
					<span>Presenter notes</span>
				</Button>
				<Button
					variant={stageOpen ? 'primary' : 'neutral'}
					pressed={stageOpen}
					onclick={toggleStage}
					title="Show the current and next slide on a singers' monitor"
				>
					<Icon name="monitor" size={15} />
					<span>{stageOpen ? 'Close stage display' : 'Stage display'}</span>
				</Button>
				<Button variant="neutral" onclick={openShortcuts}>
					<Icon name="keyboard" size={15} />
					<span>Shortcuts</span>
				</Button>
			</div>
		</header>

		{#if outputStore.state.displayDisconnected}
			<div class="ds-confirm-bar mx-4 mt-2.5" role="alert">
				<div class="flex items-center gap-2 text-body font-semibold text-ink">
					<Icon name="alert-triangle" size={16} class="text-danger" />
					<span>
						Target projector disconnected. Live output was safely paused—reconnect or choose a
						display.
					</span>
				</div>
				<a href={resolve('output/setup')} class="ds-btn-neutral ds-btn-sm">
					<Icon name="monitor" size={14} />
					<span>Output setup</span>
				</a>
			</div>
		{/if}

		<div
			class={[
				'runner-status-grid grid gap-x-4 gap-y-2 border-b border-border bg-surface px-4 py-2.5 text-label text-ink md:grid-cols-[minmax(0,1.25fr)_repeat(3,minmax(0,1fr))]',
				{ 'runner-status-compact': showPresenterNotes }
			]}
		>
			<div class="min-w-0">
				<span class="block text-xs font-semibold tracking-wide text-ink-muted uppercase">
					Output
				</span>
				<strong
					class="runner-output-mode flex items-center gap-1.5 truncate"
					data-mode={outputStore.state.liveWindowOpen ? outputStore.state.mode : 'closed'}
					title={outputConfidence}
				>
					{#if outputStore.state.liveWindowOpen && outputStore.state.mode === 'live'}
						<span class="ds-live-dot is-pulsing" aria-hidden="true"></span>
					{/if}
					<span class="truncate">{outputConfidence}</span>
				</strong>
			</div>
			<div class="min-w-0">
				<span class="block text-xs font-semibold tracking-wide text-ink-muted uppercase">
					Live slide
				</span>
				<strong class="text-ink tabular-nums">
					{liveItem ? `${liveSlidePosition} / ${liveSlideCount || 1}` : 'Nothing live'}
				</strong>
			</div>
			<div class="min-w-0">
				<span class="block text-xs font-semibold tracking-wide text-ink-muted uppercase">
					Live item
				</span>
				<strong class="block truncate text-ink">{liveTitle || 'None'}</strong>
			</div>
			<div class="min-w-0">
				<span class="block text-xs font-semibold tracking-wide text-ink-muted uppercase">Next</span>
				<strong class="block truncate text-ink">{nextTitle}</strong>
			</div>
		</div>

		<!-- Three-pane body -->
		<div
			class={[
				'runner-workspace grid min-h-0 flex-1 overflow-hidden',
				{ 'runner-notes-open': showPresenterNotes }
			]}
			style={`--service-pane-width: ${servicePaneWidth}px;`}
		>
			<!-- Left: Service order -->
			<aside class="relative flex flex-col overflow-hidden border-r border-border bg-surface">
				<div class="flex items-center justify-between gap-2 border-b border-border px-3 py-2.5">
					<div class="min-w-0">
						<h3 class="text-xs font-semibold tracking-wide text-ink-muted uppercase">
							Service order
						</h3>
						<p class="truncate text-title font-bold text-ink">
							{serviceStore.currentService?.name}
						</p>
					</div>
					<span class="ds-pill">{serviceStore.items.length}</span>
				</div>
				<div class="flex-1 space-y-1 overflow-y-auto p-2">
					{#each serviceStore.items as item, i (item.id)}
						<ServiceRow
							{item}
							index={i}
							isSelected={serviceStore.selectedItemId === item.id}
							isLive={serviceStore.liveItemId === item.id}
							onclick={() => selectItem(item.id)}
						/>
					{:else}
						<p class="p-3 text-body text-ink-muted">No items yet. Use Add to build your service.</p>
					{/each}
				</div>
				{#if showPresenterNotes}
					<div
						class="runner-notes-previews grid shrink-0 grid-cols-2 gap-2 border-t border-border p-3"
						role="region"
						aria-label="Presentation previews"
					>
						<div>
							<PreviewFrame slide={projectedSlide} variant="live" mode={outputStore.state.mode} />
							<p class="mt-1 truncate text-label text-ink-muted">{liveTitle || 'Nothing live'}</p>
						</div>
						<div>
							<PreviewFrame slide={serviceStore.nextSlide} variant="next" />
							<p class="mt-1 truncate text-label text-ink-muted">{nextTitle}</p>
						</div>
					</div>
				{/if}
				<details class="shrink-0" open={!showPresenterNotes}>
					<summary
						hidden={!showPresenterNotes}
						class="cursor-pointer border-t border-border px-3 py-2 text-label font-semibold text-ink"
					>
						Service actions
					</summary>
					<fieldset
						class="runner-service-actions max-h-56 overflow-y-auto border-t border-border bg-bg/40 p-2"
						aria-label="Service actions"
						disabled={!!editingSlide}
					>
						<Button
							size="sm"
							variant="neutral"
							onclick={toggleAddPanel}
							disabled={isLoadingLibrary || isAddingItem}
							pressed={showAddPanel}
						>
							Add
						</Button>
						<Button
							size="sm"
							variant="neutral"
							onclick={handleMoveUp}
							disabled={!serviceStore.selectedItemId}
						>
							Move up
						</Button>
						<Button
							size="sm"
							variant="neutral"
							onclick={handleMoveDown}
							disabled={!serviceStore.selectedItemId}
						>
							Move down
						</Button>
						<Button
							size="sm"
							variant="neutral"
							onclick={handleUndoServiceOrder}
							disabled={!lastServiceOrderBeforeMove}
						>
							Undo move
						</Button>
						<Button
							size="sm"
							variant="neutral"
							onclick={handleDuplicateItem}
							disabled={!serviceStore.selectedItemId}
						>
							Duplicate
						</Button>
						<Button
							size="sm"
							variant="neutral"
							onclick={startRenameSelected}
							disabled={!serviceStore.selectedItemId}
						>
							Rename
						</Button>
						<Button
							size="sm"
							variant={pendingRemoveItemId === serviceStore.selectedItemId ? 'danger' : 'neutral'}
							onclick={handleDeleteItem}
							disabled={!serviceStore.selectedItemId}
						>
							{pendingRemoveItemId === serviceStore.selectedItemId ? 'Confirm remove' : 'Remove'}
						</Button>
						<Button
							size="sm"
							variant="neutral"
							onclick={handleUndoRemove}
							disabled={!lastRemovedItem}
						>
							Undo remove
						</Button>
					</fieldset>
				</details>
				<button
					type="button"
					class="runner-pane-resizer"
					aria-label="Resize service order pane"
					title="Drag to resize service order pane. Use Left or Right arrow when focused."
					onpointerdown={startServicePaneResize}
					onpointermove={resizeServicePane}
					onpointerup={stopServicePaneResize}
					onpointercancel={stopServicePaneResize}
					onkeydown={resizeServicePaneWithKeyboard}
				></button>

				{#if showAddPanel}
					<dialog
						{@attach attachAddDialog}
						onclose={() => (showAddPanel = false)}
						aria-labelledby="runner-add-title"
						class="m-auto max-h-[85vh] w-[min(560px,calc(100vw-2rem))] rounded-lg border border-border bg-surface-raised p-0 text-ink shadow-(--shadow-dialog) backdrop:bg-[#0009]"
					>
						<section
							aria-label="Add to service"
							aria-busy={isLoadingLibrary || isAddingItem}
							class="flex max-h-[80vh] min-h-0 flex-col p-5"
						>
							<div class="mb-4 flex items-center justify-between gap-3">
								<h4 id="runner-add-title" class="text-headline font-bold">Add to service</h4>
								<Button variant="neutral" size="sm" onclick={() => addDialog?.close()}>
									<Icon name="x" size={14} />
									<span>Close</span>
								</Button>
							</div>
							<div class="mb-3 flex flex-wrap gap-2" role="group" aria-label="Library category">
								{#each ['slides', 'songs', 'media'] as category (category)}
									<Button
										size="sm"
										pressed={addCategory === category}
										variant={addCategory === category ? 'primary' : 'neutral'}
										disabled={isAddingItem}
										onclick={() => (addCategory = category as typeof addCategory)}
									>
										{category === 'slides' ? 'Slides' : category === 'songs' ? 'Songs' : 'Media'}
									</Button>
								{/each}
							</div>
							<div class="mb-3 grid gap-2.5">
								<label class="ds-field">
									<span class="sr-only">Search library</span>
									<input
										type="search"
										bind:value={librarySearch}
										placeholder="Search slides, songs, or media"
										disabled={isAddingItem}
									/>
								</label>
								<div class="ds-field">
									<label for="runner-insert-position">Insert position</label>
									<select
										id="runner-insert-position"
										bind:value={insertPosition}
										disabled={isAddingItem}
									>
										<option value="end">End of service</option>
										<option value="after" disabled={!selectedItem}>
											After {selectedItem?.snapshot_title || 'selected item'}
										</option>
									</select>
								</div>
							</div>
							<div class="min-h-0 overflow-y-auto" aria-live="polite">
								{#if isLoadingLibrary}
									<p class="py-4 text-body text-ink-muted">Loading library…</p>
								{:else if addCategory === 'slides'}
									<a href={resolve('slides')} class="ds-btn-neutral ds-btn-sm mb-3">
										<Icon name="plus" size={14} />
										<span>New slide</span>
									</a>
									{#each filteredSlideGroups as group (group.id)}
										<div class="border-t border-border py-2">
											<button
												type="button"
												aria-label={`Add ${group.slides.length === 1 ? 'slide' : 'group'}: ${group.name}`}
												class="block w-full rounded-sm px-2.5 py-2 text-left text-body font-semibold transition-colors hover:bg-primary-soft"
												disabled={isAddingItem || group.slides.length === 0}
												onclick={() => handleAddSlides(group)}
											>
												{group.name}<span class="block text-label font-normal text-ink-muted">
													{group.slides.length === 1
														? 'Individual slide'
														: `Add all ${group.slides.length} slides`}
												</span>
											</button>
											{#if group.slides.length > 1}
												{#each group.slides as slide, index (slide.id)}
													<button
														type="button"
														aria-label={`Add slide: ${slide.title || `Slide ${index + 1}`}`}
														class="block w-full rounded-sm px-3 py-1.5 text-left text-body transition-colors hover:bg-primary-soft"
														disabled={isAddingItem}
														onclick={() => handleAddSlides(group, index)}
													>
														{index + 1}. {slide.title || `Slide ${index + 1}`}<span
															class="block text-label text-ink-muted"
														>
															Add this slide only
														</span>
													</button>
												{/each}
											{/if}
										</div>
									{:else}
										<p class="text-body text-ink-muted">
											{searchQuery
												? 'No slides match your search.'
												: 'No saved slides yet. Create a slide to add it here.'}
										</p>
									{/each}
								{:else if addCategory === 'songs'}
									{#each filteredSongs as song (song.id)}
										<button
											type="button"
											class="block w-full rounded-sm px-2.5 py-2 text-left text-body font-medium transition-colors hover:bg-primary-soft"
											disabled={isAddingItem}
											onclick={() => handleAddSong(song)}
										>
											{song.title}
										</button>
									{:else}
										<p class="text-label text-ink-muted">
											{searchQuery ? 'No songs match your search.' : 'No songs in library.'}
											<a href={resolve('songs')} class="text-primary underline">Add songs</a>
										</p>
									{/each}
								{:else}
									<Button
										size="sm"
										variant="neutral"
										onclick={handleAddMedia}
										disabled={isAddingItem}
									>
										<Icon name="plus" size={14} />
										<span>Add media file</span>
									</Button>
									<div class="mt-2 divide-y divide-border">
										{#each filteredMedia as media (media.id)}
											<button
												type="button"
												aria-label={`Add media: ${media.name}`}
												class="block w-full rounded-sm px-2.5 py-2 text-left text-body transition-colors hover:bg-primary-soft"
												disabled={isAddingItem}
												onclick={() => handleAddLibraryMedia(media)}
											>
												{media.name}<span class="block text-label text-ink-muted">
													{media.media_type}
												</span>
											</button>
										{:else}
											<p class="mt-2 text-body text-ink-muted">
												{searchQuery
													? 'No media matches your search.'
													: 'No media in the library. Choose a media file to add it.'}
											</p>
										{/each}
									</div>
								{/if}
							</div>
						</section>
					</dialog>
				{/if}
			</aside>

			<!-- Center: Selected item + slides + preview -->
			{#if !showPresenterNotes}
				<div class="flex flex-col gap-4 overflow-y-auto p-4">
					{#if editingSlide}
						{#key `${editingSlide.itemId}:${editingSlide.index}`}
							<ServiceSlideEditor
								slide={editingSlide.slide}
								onsave={saveSlideEdit}
								oncancel={() => (editingSlide = null)}
							/>
						{/key}
					{:else if selectedItem}
						<div class="flex flex-wrap items-start justify-between gap-3">
							<div class="min-w-0">
								<h3 class="truncate text-title font-bold text-ink">
									{selectedItem.snapshot_title ?? selectedItem.song?.title ?? 'Untitled'}
								</h3>
								<p class="text-label text-ink-muted tabular-nums">
									{selectedSlides.length} slide{selectedSlides.length !== 1 ? 's' : ''}
								</p>
							</div>
							<div class="flex flex-wrap items-center gap-2">
								{#if editableSlide}
									<Button size="sm" variant="neutral" onclick={startSlideEdit}>
										<Icon name="edit" size={14} />
										<span>Edit slide</span>
									</Button>
								{/if}
								{#if selectedItem.item_type === 'slide_group' && selectedSlides.length > 1}
									<Button
										size="sm"
										variant="neutral"
										onclick={handleSeparateSlides}
										disabled={!!editingSlide ||
											isSeparatingSlides ||
											serviceStore.isItemLive(selectedItem.id)}
										title="Arrange each slide separately, with songs or media in between."
									>
										<Icon name="split" size={14} />
										<span>{isSeparatingSlides ? 'Separating…' : 'Separate slides'}</span>
									</Button>
								{/if}
							</div>
						</div>

						{#if editingTitleItemId === selectedItem.id}
							<div class="ds-card p-3">
								<label class="ds-field">
									<span>Service item title</span>
									<input
										bind:value={editingTitle}
										onkeydown={(event) => event.key === 'Enter' && saveSelectedTitle()}
									/>
								</label>
								<div class="mt-2 flex gap-2">
									<Button size="sm" variant="primary" onclick={saveSelectedTitle}>
										Save title
									</Button>
									<Button
										size="sm"
										variant="neutral"
										onclick={() => {
											editingTitleItemId = null;
											editingTitle = '';
										}}
									>
										Cancel
									</Button>
								</div>
							</div>
						{/if}

						{#if selectedItem.item_type === 'song' && songSectionLabels(selectedItem).length > 1}
							<SongArrangement
								labels={songSectionLabels(selectedItem)}
								arrangement={parseArrangement(selectedItem.custom_data)}
								disabled={serviceStore.isItemLive(selectedItem.id)}
								onchange={saveArrangement}
							/>
						{/if}

						<!-- Slide tiles -->
						<div class="flex gap-2 overflow-x-auto pb-1">
							{#each selectedSlides as slide, i (i)}
								<div class="shrink-0" style="width: 124px;">
									<SlideTile
										{slide}
										index={i}
										isSelected={serviceStore.selectedSlideIndex === i}
										isLive={serviceStore.liveItemId === serviceStore.selectedItemId &&
											serviceStore.liveSlideIndex === i}
										onclick={() => selectSlide(i)}
									/>
								</div>
							{/each}
						</div>

						<div class="min-h-0 flex-1">
							<PreviewFrame slide={serviceStore.currentSelectedSlide} variant="selected" />
						</div>
					{:else}
						<div class="ds-empty-state-wrap is-centered">
							<div class="ds-empty-state">
								<h3>Select a service item</h3>
								<p>Choose an item in the service order or click Add to cue slides and media.</p>
							</div>
						</div>
					{/if}
				</div>
			{/if}

			<div class="runner-notes-panel" hidden={!showPresenterNotes}>
				{#if selectedItem}
					<div class="runner-notes-cue">
						<strong>{selectedItem.snapshot_title ?? 'Selected item'}</strong>
						<label for="notes-slide-cue">Cue slide</label>
						<select
							id="notes-slide-cue"
							value={serviceStore.selectedSlideIndex}
							onchange={(event) => serviceStore.selectSlide(Number(event.currentTarget.value))}
						>
							{#each selectedSlides as slide, index (index)}
								<option value={index}>{index + 1}. {slide.title || `Slide ${index + 1}`}</option>
							{/each}
						</select>
					</div>
				{/if}
				{#key serviceStore.currentService!.id}
					<PresenterNotes
						visible={showPresenterNotes}
						serviceId={serviceStore.currentService!.id}
						markdown={serviceStore.currentService?.presenter_notes ?? ''}
						targetMinutes={serviceStore.currentService?.presenter_duration_minutes ?? 30}
						onsave={(markdown, minutes) => serviceStore.savePresenterNotes(markdown, minutes)}
					/>
				{/key}
			</div>

			<!-- Right: Live + Next previews -->
			{#if !showPresenterNotes}
				<aside
					class="runner-output-previews flex flex-col gap-4 overflow-y-auto border-l border-border bg-surface p-3"
				>
					<div>
						<PreviewFrame slide={projectedSlide} variant="live" mode={outputStore.state.mode} />
					</div>
					<div>
						<PreviewFrame slide={serviceStore.nextSlide} variant="next" />
					</div>
				</aside>
			{/if}
		</div>

		<!-- Bottom bar -->
		<footer
			class="runner-footer border-t border-border bg-surface-raised px-4 py-2 text-label text-ink-muted"
		>
			<div class="runner-footer-media">
				<span class="runner-footer-media-label">
					Media: {hasLiveMedia
						? `${liveItem?.snapshot_title ?? 'media'} · ${mediaStatus}`
						: 'none selected'}
				</span>
				{#if hasLiveMedia}
					<div class="runner-media-controls">
						<Button
							size="sm"
							variant="neutral"
							onclick={() => handleMediaSkip(-10)}
							disabled={!canSeekMedia}
						>
							-10s
						</Button>
						<Button size="sm" variant="neutral" onclick={() => handleMediaControl('play')}>
							Play
						</Button>
						<Button size="sm" variant="neutral" onclick={() => handleMediaControl('pause')}>
							Pause
						</Button>
						<Button size="sm" variant="neutral" onclick={() => handleMediaControl('stop')}>
							Stop
						</Button>
						<Button
							size="sm"
							variant="neutral"
							onclick={() => handleMediaSkip(10)}
							disabled={!canSeekMedia}
						>
							+10s
						</Button>
						<input
							class="runner-media-slider accent-live"
							type="range"
							min="0"
							max={Math.max(0, mediaDuration)}
							step="0.25"
							value={mediaCurrentTime}
							disabled={!canSeekMedia}
							aria-label="Media playback position"
							onchange={(event) => handleMediaSeek(event.currentTarget.valueAsNumber)}
						/>
						<span class="shrink-0 tabular-nums">
							{formatMediaTime(mediaCurrentTime)} / {canSeekMedia
								? formatMediaTime(mediaDuration)
								: '--:--'}
						</span>
					</div>
				{/if}
			</div>
			<span class="runner-footer-status">
				Output: {outputTarget}
				{outputStore.state.liveWindowOpen ? '' : '(closed)'} · Service order saved automatically
			</span>
		</footer>

		<dialog
			{@attach (element) => {
				shortcutDialog = element;
				return () => {
					shortcutDialog = undefined;
				};
			}}
			aria-labelledby="runner-shortcuts-title"
			class="m-auto max-h-[calc(100vh-2rem)] w-[min(496px,calc(100vw-2rem))] overflow-y-auto overscroll-contain rounded-lg border border-border bg-surface-raised p-5 text-ink shadow-(--shadow-dialog) backdrop:bg-[#0009]"
		>
			<div class="flex items-center justify-between gap-4">
				<h3 id="runner-shortcuts-title" class="text-headline font-bold">
					Service runner shortcuts
				</h3>
				<form method="dialog">
					<!-- svelte-ignore a11y_autofocus (Move focus into the shortcuts dialog when it opens.) -->
					<button class="ds-btn-neutral ds-btn-sm" type="submit" autofocus>Close</button>
				</form>
			</div>
			<dl class="my-4 divide-y divide-border">
				{#each runnerShortcuts as shortcut (shortcut.label)}
					<div class="flex items-center justify-between gap-3 py-2.5">
						<dt class="text-body font-medium">{shortcut.name}</dt>
						<dd>
							<kbd
								class="block rounded-sm border border-control-border bg-bg px-2.5 py-1 text-right font-sans text-label font-semibold shadow-(--surface-highlight)"
							>
								{shortcut.label}
							</kbd>
						</dd>
					</div>
				{/each}
			</dl>
			<div class="flex items-start gap-3 rounded-md border border-border bg-surface p-3">
				<input
					id="runner-single-key-shortcuts"
					type="checkbox"
					class="mt-1"
					checked={singleKeyShortcuts}
					aria-describedby="runner-single-key-description"
					onchange={setSingleKeyShortcuts}
				/>
				<div>
					<label for="runner-single-key-shortcuts" class="text-body font-semibold">
						Enable single-key shortcuts
					</label>
					<p id="runner-single-key-description" class="text-label text-ink-muted">
						Turn off Space, letters and ? while keeping arrow-key navigation.
					</p>
				</div>
			</div>
		</dialog>
	</div>
{/if}

<style>
	.runner-output-mode[data-mode='live'],
	.runner-output-mode[data-mode='logo'] {
		color: var(--color-live);
	}
	.runner-output-mode[data-mode='freeze'],
	.runner-output-mode[data-mode='test-pattern'] {
		color: var(--color-ready);
	}
	.runner-output-mode[data-mode='closed'] {
		color: var(--color-danger);
	}

	.runner-workspace {
		grid-template-columns: var(--service-pane-width) minmax(0, 1fr) 300px;
	}

	.runner-workspace > * {
		min-width: 0;
	}

	.runner-notes-panel {
		display: flex;
		flex-direction: column;
		min-height: 0;
		overflow: hidden;
	}
	.runner-notes-cue {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		padding: 8px 16px;
		border-bottom: 1px solid var(--color-border);
		background: var(--color-surface);
		font-size: 12px;
	}
	.runner-notes-cue strong {
		margin-right: auto;
	}
	.runner-notes-cue select {
		max-width: 260px;
		padding: 5px 8px;
		border: 1px solid var(--color-control-border);
		border-radius: 6px;
		background: var(--color-surface-raised);
	}
	.runner-notes-panel[hidden] {
		display: none;
	}
	.runner-workspace.runner-notes-open {
		grid-template-columns: var(--service-pane-width) minmax(0, 1fr);
		overflow: hidden;
		align-content: stretch;
		grid-template-rows: minmax(0, 1fr);
	}
	.runner-workspace.runner-notes-open > .runner-notes-panel,
	.runner-workspace.runner-notes-open > aside:first-child {
		min-height: 0;
		max-height: none;
	}
	.runner-notes-open .runner-service-actions {
		max-height: none;
		flex-shrink: 0;
	}

	@media (max-width: 1200px) {
		.runner-workspace {
			grid-template-columns: minmax(180px, 30%) minmax(0, 1fr);
			overflow-y: auto;
			align-content: start;
		}

		.runner-workspace > :first-child,
		.runner-workspace > :nth-child(2) {
			min-height: 360px;
			max-height: 70vh;
			overflow-y: auto;
		}

		.runner-output-previews {
			grid-column: 1 / -1;
			display: grid;
			grid-template-columns: repeat(2, minmax(0, 1fr));
			border-top: 1px solid var(--color-border);
		}

		.runner-pane-resizer {
			display: none;
		}
	}

	.runner-action-bar,
	.runner-action-group {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
	}
	.runner-action-bar {
		gap: 6px 8px;
	}
	.runner-action-group {
		gap: 4px;
		padding-inline-end: 8px;
		border-inline-end: 1px solid var(--color-border);
	}
	.runner-action-group:last-child {
		padding-inline-end: 0;
		border-inline-end: none;
	}
	.runner-action-group > :global(button) {
		min-height: 32px;
		gap: 5px;
		padding-inline: 8px;
		font-size: var(--text-label);
	}

	.runner-service-actions {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
		gap: 6px;
	}

	.runner-service-actions :global(button) {
		width: 100%;
		min-width: 0;
	}

	.runner-pane-resizer {
		position: absolute;
		top: 0;
		right: -5px;
		z-index: 10;
		width: 10px;
		height: 100%;
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		cursor: col-resize;
		touch-action: none;
	}

	.runner-pane-resizer::after {
		position: absolute;
		top: 12px;
		right: 4px;
		bottom: 12px;
		width: 2px;
		border-radius: 999px;
		background: color-mix(in oklab, var(--color-border) 65%, transparent);
		content: '';
		transition:
			background var(--duration-fast) var(--ease-state),
			width var(--duration-fast) var(--ease-state);
	}

	.runner-pane-resizer:hover::after,
	.runner-pane-resizer:focus-visible::after {
		right: 3px;
		width: 4px;
		background: var(--color-primary);
	}

	.runner-footer {
		display: flex;
		align-items: center;
		gap: 12px;
		overflow: hidden;
	}

	.runner-footer-media {
		min-width: 0;
		flex: 1 1 auto;
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.runner-media-controls {
		display: flex;
		flex: 0 0 auto;
		align-items: center;
		gap: 6px;
	}

	.runner-footer-media-label {
		min-width: 0;
		overflow-x: auto;
		overflow-y: hidden;
		scrollbar-width: thin;
		white-space: nowrap;
		max-width: 28ch;
		flex: 0 1 28ch;
		font-weight: 650;
		text-overflow: ellipsis;
	}

	.runner-media-slider {
		min-width: 140px;
		max-width: 280px;
		flex: 1 1 180px;
	}

	.runner-footer-status {
		min-width: 0;
		max-width: 55vw;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		text-align: right;
	}

	@media (max-height: 720px) {
		.runner-status-grid.runner-status-compact {
			display: none;
		}
	}

	@media (max-width: 1180px) {
		.runner-footer {
			gap: 10px;
		}

		.runner-footer-media-label {
			max-width: 20ch;
			flex-basis: 20ch;
		}
	}
</style>
