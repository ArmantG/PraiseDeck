<script lang="ts">
	import { onMount } from 'svelte';
	import { beforeNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { Path } from '$app/types';
	import { tryElectron } from '#lib/electron.ts';
	import { serviceStore } from '#lib/stores/service.svelte.ts';
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import LyricStyleEditor from '#lib/components/LyricStyleEditor.svelte';
	import PreviewFrame from '#lib/components/PreviewFrame.svelte';
	import ToastRelay from '#lib/components/ToastRelay.svelte';
	import { generateSlidesFromSection, type SplitMode } from '#lib/utils/slides.ts';
	import type { SectionType, Slide, Song, Theme } from '#lib/types.ts';

	interface EditableSection {
		section_type: SectionType;
		section_label: string | null;
		lyrics: string;
	}

	let songs = $state<Song[]>([]);
	let searchQuery = $state('');
	let editingSong = $state<Song | null>(null);
	let songTitle = $state('');
	let songAuthor = $state('');
	let songCopyright = $state('');
	let songCcliNumber = $state('');
	let songKey = $state('');
	let songTempo = $state('');
	let songNotes = $state('');
	let sections = $state<EditableSection[]>([]);
	let selectedSectionIndex = $state(0);
	let splitMode = $state<SplitMode>('auto');
	let isBusy = $state(false);
	let pendingDeleteSongId = $state<string | null>(null);
	let pendingDiscardAction = $state<{ label: string; run: () => void | Promise<void> } | null>(
		null
	);
	let allowDirtyNavigation = $state(false);
	let message = $state('');
	let error = $state('');

	function snapshotEditorState(): string {
		return JSON.stringify({
			id: editingSong?.id ?? null,
			title: songTitle,
			author: songAuthor,
			copyright: songCopyright,
			ccli: songCcliNumber,
			key: songKey,
			tempo: songTempo,
			notes: songNotes,
			sections: sections.map((s) => ({
				section_type: s.section_type,
				section_label: s.section_label ?? '',
				lyrics: s.lyrics
			}))
		});
	}

	let savedSnapshot = $state(snapshotEditorState());
	const hasUnsavedChanges = $derived(snapshotEditorState() !== savedSnapshot);

	function markClean() {
		savedSnapshot = snapshotEditorState();
		pendingDiscardAction = null;
	}

	onMount(async () => {
		await loadSongs();
	});

	beforeNavigate(({ cancel, to }) => {
		if (allowDirtyNavigation || !hasUnsavedChanges || !to) return;
		cancel();
		const targetPath =
			`${to.url.pathname.replace(/^\//, '')}${to.url.search}${to.url.hash}` as Path;
		pendingDiscardAction = {
			label: `Leave the song editor and discard unsaved edits to "${songTitle.trim() || 'Untitled song'}"?`,
			run: async () => {
				allowDirtyNavigation = true;
				try {
					await goto(resolve(targetPath));
				} finally {
					allowDirtyNavigation = false;
				}
			}
		};
	});

	async function loadSongs() {
		const api = tryElectron();
		if (!api) return;
		try {
			songs = await api.db.songs.list();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not load song library.';
		}
	}

	const librarySongs = $derived(
		(searchQuery
			? songs.filter((song) => {
					const query = searchQuery.toLowerCase();
					return [
						song.title,
						song.alternate_title,
						song.author,
						song.ccli_number,
						song.key,
						song.tempo,
						song.notes,
						song.raw_lyrics
					]
						.filter(Boolean)
						.some((value) => String(value).toLowerCase().includes(query));
				})
			: songs
		)
			.slice()
			.sort((a, b) => {
				const aUsed = a.last_used_at ?? 0;
				const bUsed = b.last_used_at ?? 0;
				if (aUsed !== bUsed) return bUsed - aUsed;
				return a.title.localeCompare(b.title);
			})
	);

	const duplicateTitle = $derived(
		songs.some(
			(song) =>
				song.id !== editingSong?.id &&
				song.title.trim().toLowerCase() === songTitle.trim().toLowerCase()
		)
	);

	const sectionTypes: { type: SectionType; label: string }[] = [
		{ type: 'verse', label: 'Verse' },
		{ type: 'chorus', label: 'Chorus' },
		{ type: 'bridge', label: 'Bridge' },
		{ type: 'tag', label: 'Tag' },
		{ type: 'ending', label: 'Ending' },
		{ type: 'custom', label: 'Custom' }
	];

	function buildPreviewSlides(theme: Theme): Slide[] {
		if (sections.length === 0) return [];
		const section = sections[selectedSectionIndex];
		if (!section) return [];
		return generateSlidesFromSection(
			{
				id: 'preview',
				song_id: 'preview',
				section_type: section.section_type,
				section_label: section.section_label,
				sequence_order: selectedSectionIndex,
				lyrics: section.lyrics
			},
			splitMode,
			theme
		);
	}

	function applyNewSong() {
		message = '';
		error = '';
		pendingDeleteSongId = null;
		editingSong = null;
		songTitle = '';
		songAuthor = '';
		songCopyright = '';
		songCcliNumber = '';
		songKey = '';
		songTempo = '';
		songNotes = '';
		sections = [{ section_type: 'verse', section_label: 'Verse 1', lyrics: '' }];
		selectedSectionIndex = 0;
		markClean();
	}

	function newSong() {
		if (hasUnsavedChanges) {
			pendingDiscardAction = {
				label: 'Start a new song and discard unsaved edits?',
				run: () => applyNewSong()
			};
			return;
		}
		applyNewSong();
	}

	function applyLoadSong(song: Song) {
		message = '';
		error = '';
		pendingDeleteSongId = null;
		editingSong = song;
		songTitle = song.title;
		songAuthor = song.author ?? '';
		songCopyright = song.copyright ?? '';
		songCcliNumber = song.ccli_number ?? '';
		songKey = song.key ?? '';
		songTempo = song.tempo ?? '';
		songNotes = song.notes ?? '';
		sections = song.sections.map((s) => ({
			section_type: s.section_type,
			section_label: s.section_label,
			lyrics: s.lyrics
		}));
		selectedSectionIndex = 0;
		markClean();
	}

	function loadSong(song: Song) {
		if (editingSong?.id === song.id) return;
		if (hasUnsavedChanges) {
			pendingDiscardAction = {
				label: `Load "${song.title}" and discard unsaved edits?`,
				run: () => applyLoadSong(song)
			};
			return;
		}
		applyLoadSong(song);
	}

	function duplicateCurrentSong() {
		if (!editingSong) return;
		pendingDeleteSongId = null;
		editingSong = null;
		songTitle = `${songTitle} (copy)`;
		message = 'Editing a copy. Save it to create a new library song.';
		error = '';
	}

	function addSection(type: SectionType) {
		const existingOfType = sections.filter((s) => s.section_type === type).length;
		const label =
			type === 'chorus' || type === 'bridge' || type === 'tag' || type === 'ending'
				? (sectionTypes.find((st) => st.type === type)?.label ?? type)
				: `${sectionTypes.find((st) => st.type === type)?.label} ${existingOfType + 1}`;
		sections = [...sections, { section_type: type, section_label: label, lyrics: '' }];
		selectedSectionIndex = sections.length - 1;
	}

	function removeSection(index: number) {
		if (sections.length <= 1) return;
		sections = sections.filter((_, i) => i !== index);
		if (selectedSectionIndex >= sections.length) {
			selectedSectionIndex = sections.length - 1;
		}
	}

	function moveSection(index: number, direction: -1 | 1) {
		const nextIndex = index + direction;
		if (nextIndex < 0 || nextIndex >= sections.length) return;
		const copy = [...sections];
		const [item] = copy.splice(index, 1);
		if (!item) return;
		copy.splice(nextIndex, 0, item);
		sections = copy;
		selectedSectionIndex = nextIndex;
	}

	function ensureActiveSection() {
		if (sections.length === 0) {
			sections = [{ section_type: 'verse', section_label: 'Verse 1', lyrics: '' }];
			selectedSectionIndex = 0;
		}
	}

	function updateSectionLabel(label: string) {
		ensureActiveSection();
		const active = sections[selectedSectionIndex];
		if (!active) return;
		active.section_label = label;
		sections = [...sections];
	}

	function updateSectionLyrics(text: string) {
		ensureActiveSection();
		const active = sections[selectedSectionIndex];
		if (!active) return;
		active.lyrics = text;
		sections = [...sections];
	}

	async function handleSave() {
		if (isBusy) return;
		message = '';
		error = '';
		if (!songTitle.trim()) {
			error = 'Song title is required.';
			return;
		}
		const api = tryElectron();
		if (!api) {
			error = 'Run the desktop app to save songs.';
			return;
		}
		const nonEmptySections = sections.filter((section) => section.lyrics.trim());
		if (nonEmptySections.length === 0) {
			error = 'Add lyrics to at least one section before saving.';
			return;
		}

		const songInput = {
			title: songTitle.trim(),
			author: songAuthor || null,
			copyright: songCopyright || null,
			ccli_number: songCcliNumber || null,
			key: songKey || null,
			tempo: songTempo || null,
			notes: songNotes || null,
			sections: nonEmptySections.map((s, i) => ({
				section_type: s.section_type,
				section_label: s.section_label,
				sequence_order: i,
				lyrics: s.lyrics
			})),
			raw_lyrics: nonEmptySections.map((s) => s.lyrics).join('\n\n')
		};

		isBusy = true;
		try {
			if (editingSong) {
				editingSong = await api.db.songs.update(editingSong.id, songInput);
				message = `Saved ${editingSong.title}.`;
			} else {
				const created = await api.db.songs.create(songInput);
				editingSong = created;
				message = `Created ${created.title}.`;
			}
			applyLoadSong(editingSong);
			await loadSongs();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not save song.';
		} finally {
			isBusy = false;
		}
	}

	async function deleteCurrentSong() {
		if (!editingSong || isBusy) return;
		const api = tryElectron();
		if (!api) {
			error = 'Run the desktop app to delete songs.';
			return;
		}
		isBusy = true;
		error = '';
		try {
			const deletedTitle = editingSong.title;
			await api.db.songs.delete(editingSong.id);
			applyNewSong();
			message = `Deleted ${deletedTitle}.`;
			await loadSongs();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not delete song.';
		} finally {
			isBusy = false;
			pendingDeleteSongId = null;
		}
	}

	async function handleAddToService() {
		if (!editingSong || !serviceStore.currentService || isBusy) return;
		isBusy = true;
		error = '';
		try {
			await serviceStore.addSongToService(editingSong);
			message = `Added ${editingSong.title} to the current service.`;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not add song to service.';
		} finally {
			isBusy = false;
		}
	}
</script>

<div class="flex h-full flex-col">
	<ToastRelay {error} {message} />

	<!-- Header -->
	<header class="ds-page-header">
		<div class="min-w-0 flex-1">
			<div class="flex flex-wrap items-center gap-2.5">
				<h2 class="text-headline font-bold tracking-tight text-ink">Song editor</h2>
				{#if hasUnsavedChanges}
					<span class="ds-pill tone-ready">Unsaved changes</span>
				{:else if editingSong}
					<span class="ds-pill tone-primary">{editingSong.sections.length} sections</span>
				{/if}
			</div>
			<p class="mt-0.5 text-label text-ink-muted">
				Arrange worship sections, tune split rules, and push slides straight to your service.
			</p>
		</div>
		<div class="flex flex-wrap gap-2">
			<Button variant="neutral" onclick={newSong} disabled={isBusy}>
				<Icon name="plus" size={15} />
				New song
			</Button>
			<Button variant="neutral" onclick={() => goto(resolve('songs/import'))} disabled={isBusy}>
				<Icon name="upload" size={15} />
				Import songs
			</Button>
			<Button variant="neutral" onclick={duplicateCurrentSong} disabled={!editingSong || isBusy}>
				<Icon name="copy" size={15} />
				Duplicate
			</Button>
			<Button variant="primary" onclick={handleSave} disabled={!songTitle.trim() || isBusy}>
				<Icon name="check" size={15} />
				Save to library
			</Button>
			{#if editingSong}
				<Button
					variant="danger"
					onclick={() => (pendingDeleteSongId = editingSong!.id)}
					disabled={isBusy}
				>
					<Icon name="trash" size={15} />
					Delete song
				</Button>
			{/if}
			<Button
				variant="neutral"
				onclick={handleAddToService}
				disabled={!editingSong || !serviceStore.currentService || isBusy}
			>
				<Icon name="chevron-right" size={15} />
				Add to service
			</Button>
		</div>
	</header>

	{#if editingSong && pendingDeleteSongId === editingSong.id}
		<div class="ds-confirm-bar">
			<p class="min-w-0 flex-1 text-body text-ink">
				Delete "{editingSong.title}" from the song library? Songs already in a service remain
				intact.
			</p>
			<Button variant="danger" size="sm" onclick={deleteCurrentSong} disabled={isBusy}>
				Confirm delete
			</Button>
			<Button
				variant="neutral"
				size="sm"
				onclick={() => (pendingDeleteSongId = null)}
				disabled={isBusy}
			>
				Cancel
			</Button>
		</div>
	{/if}

	{#if pendingDiscardAction}
		<div class="ds-confirm-bar">
			<p class="min-w-0 flex-1 text-body text-ink">{pendingDiscardAction.label}</p>
			<Button
				variant="danger"
				size="sm"
				onclick={async () => {
					const action = pendingDiscardAction;
					pendingDiscardAction = null;
					await action?.run();
				}}
			>
				Discard changes
			</Button>
			<Button variant="neutral" size="sm" onclick={() => (pendingDiscardAction = null)}>
				Keep editing
			</Button>
		</div>
	{/if}

	<!-- Three-pane body -->
	<div
		class="ds-editor-layout ds-editor-with-preview"
		style="--editor-columns: 236px minmax(0, 1fr) 328px;"
	>
		<!-- Left: Song library -->
		<aside
			data-editor-library
			class="flex min-w-0 flex-col overflow-hidden border-r border-border bg-surface"
		>
			<div class="border-b border-border p-3">
				<label class="ds-field">
					<span class="flex items-center gap-1.5">
						<Icon name="search" size={13} class="text-ink-muted" />
						Search songs
					</span>
					<input
						type="search"
						placeholder="Title, author, or lyrics"
						bind:value={searchQuery}
						class="min-w-0"
					/>
				</label>
				<p class="mt-2 text-label text-ink-muted tabular-nums">
					{librarySongs.length} of {songs.length} songs
				</p>
			</div>
			<div class="flex-1 overflow-y-auto p-2">
				{#each librarySongs as song (song.id)}
					<button
						type="button"
						class="mb-1 block w-full rounded-md border px-3 py-2 text-left text-body transition-colors {editingSong?.id ===
						song.id
							? 'border-l-2 border-primary/45 border-l-primary bg-primary-soft font-medium text-ink'
							: 'border-transparent hover:bg-surface-raised'}"
						onclick={() => loadSong(song)}
					>
						<span class="block truncate text-ink">{song.title}</span>
						{#if song.author}
							<span class="mt-0.5 block truncate text-label text-ink-muted">{song.author}</span>
						{/if}
						<span class="mt-1 flex flex-wrap items-center gap-2 text-label text-ink-muted">
							{#if song.key}
								<span class="rounded bg-bg px-1.5 py-0.5 font-medium text-ink">{song.key}</span>
							{/if}
							{#if song.last_used_at}
								<span>Used {new Date(song.last_used_at).toLocaleDateString()}</span>
							{/if}
						</span>
					</button>
				{:else}
					{#if songs.length === 0}
						<div class="p-3 text-label text-ink-muted">
							<p>No songs yet.</p>
							<p class="mt-1">
								<a
									class="font-semibold text-primary hover:underline"
									href={resolve('songs/import')}
								>
									Import SongSelect files or 30 starter hymns
								</a>
							</p>
						</div>
					{:else}
						<p class="p-3 text-label text-ink-muted">No songs found.</p>
					{/if}
				{/each}
			</div>
		</aside>

		<!-- Center: Editor -->
		<div class="flex min-w-0 flex-col gap-4 overflow-y-auto p-4 sm:p-5">
			<!-- Song details -->
			<section class="ds-card flex flex-col gap-3 p-4">
				<div class="grid grid-cols-1 gap-3 xl:grid-cols-2">
					<label class="ds-field min-w-0">
						<span>Title</span>
						<input type="text" bind:value={songTitle} placeholder="Amazing Grace" class="min-w-0" />
						{#if duplicateTitle && songTitle.trim()}
							<span class="text-label text-ready">A song with this title already exists.</span>
						{/if}
					</label>
					<label class="ds-field min-w-0">
						<span>Author</span>
						<input type="text" bind:value={songAuthor} placeholder="John Newton" class="min-w-0" />
					</label>
					<label class="ds-field min-w-0">
						<span>Copyright</span>
						<input
							type="text"
							bind:value={songCopyright}
							placeholder="Public domain, publisher, or license note"
							class="min-w-0"
						/>
					</label>
					<label class="ds-field min-w-0">
						<span>CCLI number</span>
						<input type="text" bind:value={songCcliNumber} placeholder="Optional" class="min-w-0" />
					</label>
					<label class="ds-field min-w-0">
						<span>Key</span>
						<input type="text" bind:value={songKey} placeholder="G" class="min-w-0" />
					</label>
					<label class="ds-field min-w-0">
						<span>Tempo</span>
						<input
							type="text"
							bind:value={songTempo}
							placeholder="Slow, 72 BPM, upbeat"
							class="min-w-0"
						/>
					</label>
				</div>

				<label class="ds-field min-w-0">
					<span>Notes</span>
					<input
						type="text"
						bind:value={songNotes}
						placeholder="Intro twice, repeat chorus, worship leader note"
						class="min-w-0"
					/>
				</label>
			</section>

			<!-- Section tabs + arrangement controls -->
			<section class="ds-card flex flex-1 flex-col gap-3 p-4">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<div class="flex flex-wrap gap-1.5">
						{#each sections as section, i (`${section.section_type}-${i}`)}
							<button
								type="button"
								class="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-label font-semibold transition-colors {selectedSectionIndex ===
								i
									? 'border-primary bg-primary-soft text-ink'
									: 'border-border bg-surface-raised text-ink-muted hover:text-ink'}"
								onclick={() => (selectedSectionIndex = i)}
							>
								<span class="text-label tabular-nums opacity-65">{i + 1}</span>
								{section.section_label || section.section_type}
							</button>
						{/each}
					</div>
					{#if sections.length > 1}
						<div class="flex items-center gap-1">
							<button
								type="button"
								class="ds-btn-sm border-border bg-surface-raised text-ink-muted hover:text-ink disabled:opacity-40"
								disabled={selectedSectionIndex === 0}
								onclick={() => moveSection(selectedSectionIndex, -1)}
								title="Move section earlier"
							>
								<Icon name="arrow-left" size={14} />
							</button>
							<button
								type="button"
								class="ds-btn-sm border-border bg-surface-raised text-ink-muted hover:text-ink disabled:opacity-40"
								disabled={selectedSectionIndex >= sections.length - 1}
								onclick={() => moveSection(selectedSectionIndex, 1)}
								title="Move section later"
							>
								<Icon name="arrow-right" size={14} />
							</button>
						</div>
					{/if}
				</div>

				<!-- Add / remove section buttons -->
				<div class="flex flex-wrap items-center gap-1.5">
					{#each sectionTypes as st (st.type)}
						<button
							type="button"
							class="hover:border-border-strong rounded-md border border-border bg-bg px-2.5 py-1 text-label font-medium text-ink-muted transition-colors hover:text-ink"
							onclick={() => addSection(st.type)}
						>
							+ {st.label}
						</button>
					{/each}
					{#if sections.length > 1}
						<button
							type="button"
							class="rounded-md border border-danger/35 bg-danger-soft px-2.5 py-1 text-label font-medium text-danger transition-colors hover:brightness-95"
							onclick={() => removeSection(selectedSectionIndex)}
						>
							Remove section
						</button>
					{/if}
				</div>

				{#if sections[selectedSectionIndex]}
					<label class="ds-field min-w-0 sm:max-w-[260px]">
						<span>Section label</span>
						<input
							type="text"
							value={sections[selectedSectionIndex]?.section_label ?? ''}
							oninput={(e) => updateSectionLabel(e.currentTarget.value)}
							placeholder="Verse 1"
							class="min-w-0"
						/>
					</label>
				{/if}

				<!-- Lyrics editor -->
				<label class="ds-field min-h-[224px] flex-1 grid-rows-[auto_minmax(200px,1fr)]">
					<span>Lyrics — {sections[selectedSectionIndex]?.section_label || 'Verse 1'}</span>
					<textarea
						placeholder="Enter lyrics for this section…"
						value={sections[selectedSectionIndex]?.lyrics ?? ''}
						oninput={(e) => updateSectionLyrics(e.currentTarget.value)}
						class="min-w-0"></textarea>
				</label>
			</section>
		</div>

		<!-- Right: Preview + settings -->
		<aside
			data-editor-preview
			class="flex min-h-0 min-w-0 flex-col border-l border-border bg-surface"
		>
			<h3 class="sr-only">Lyric slides</h3>
			<LyricStyleEditor>
				{#snippet panel(theme, styleControls)}
					{@const previewSlides = buildPreviewSlides(theme)}
					<div class="shrink-0 border-b border-border p-3">
						<h4 class="mb-2 text-label font-semibold text-ink-muted uppercase">Slide preview</h4>
						<PreviewFrame slide={previewSlides[0] ?? null} showTextFit />
					</div>

					<div class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
						<div>
							<h4 class="mb-2 text-label font-semibold text-ink-muted uppercase">Line split</h4>
							<div class="flex flex-wrap gap-2">
								{#each ['auto', '2', '4'] as mode (mode)}
									<button
										type="button"
										aria-pressed={String(splitMode) === mode}
										class="rounded-md border px-3 py-1.5 text-label font-semibold transition-colors {String(
											splitMode
										) === mode
											? 'border-primary bg-primary-soft'
											: 'border-border bg-surface-raised text-ink-muted'}"
										onclick={() => {
											splitMode = mode === 'auto' ? 'auto' : (parseInt(mode) as SplitMode);
										}}
									>
										{mode === 'auto' ? 'Auto' : `${mode} lines`}
									</button>
								{/each}
							</div>
						</div>

						{@render styleControls()}

						<div>
							<h4 class="mb-2 text-label font-semibold text-ink-muted uppercase">
								All slides ({previewSlides.length})
							</h4>
							<div class="flex flex-col gap-2">
								{#each previewSlides as slide, i (`${slide.sectionLabel ?? 'slide'}-${i}`)}
									<div class="rounded-md border border-border bg-surface-raised p-2">
										<div class="mb-1 flex items-center justify-between">
											<span class="text-label text-ink-muted tabular-nums">{i + 1}</span>
											{#if slide.sectionLabel}
												<span class="text-label text-ink-muted">{slide.sectionLabel}</span>
											{/if}
										</div>
										<p class="line-clamp-2 text-label text-ink">{slide.body}</p>
									</div>
								{/each}
							</div>
						</div>
					</div>
				{/snippet}
			</LyricStyleEditor>
		</aside>
	</div>
</div>
