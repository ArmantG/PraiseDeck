<script lang="ts">
	import { onMount } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { tryElectron } from '#lib/electron.ts';
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import ToastRelay from '#lib/components/ToastRelay.svelte';
	import { STARTER_HYMNS } from '#lib/data/starter-hymns.ts';
	import {
		MAX_SONGS_PER_IMPORT,
		normalizeSongTitle,
		parseSongFile,
		type ParsedSong
	} from '#lib/utils/song-import.ts';

	interface Candidate {
		song: ParsedSong;
		duplicate: boolean;
		selected: boolean;
	}

	let existingTitles = new SvelteSet<string>();
	let candidates = $state<Candidate[]>([]);
	let problems = $state<string[]>([]);
	let isBusy = $state(false);
	let progress = $state('');
	let message = $state('');
	let error = $state('');
	let pasted = $state('');

	const selectedCount = $derived(candidates.filter((c) => c.selected).length);
	const duplicateCount = $derived(candidates.filter((c) => c.duplicate).length);
	const availableStarterCount = $derived.by(() => {
		const queued = new Set(candidates.map((c) => normalizeSongTitle(c.song.title)));
		return STARTER_HYMNS.filter((song) => {
			const key = normalizeSongTitle(song.title);
			return !existingTitles.has(key) && !queued.has(key);
		}).length;
	});

	onMount(async () => {
		const api = tryElectron();
		if (!api) return;
		try {
			const songs = await api.db.songs.list();
			for (const s of songs) existingTitles.add(normalizeSongTitle(s.title));
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not load song library.';
		}
	});

	function addParsed(songs: ParsedSong[], errors: string[]) {
		const seen = new SvelteSet(candidates.map((c) => normalizeSongTitle(c.song.title)));
		const next = [...candidates];
		for (const song of songs) {
			const key = normalizeSongTitle(song.title);
			const duplicate = existingTitles.has(key) || seen.has(key);
			seen.add(key);
			next.push({ song, duplicate, selected: !duplicate });
		}
		candidates = next.slice(0, MAX_SONGS_PER_IMPORT);
		problems = [...problems, ...errors];
		if (next.length > MAX_SONGS_PER_IMPORT) {
			problems = [...problems, `Only the first ${MAX_SONGS_PER_IMPORT} songs are kept per import.`];
		}
	}

	async function onFiles(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const files = [...(input.files ?? [])];
		input.value = '';
		if (files.length === 0) return;
		error = '';
		message = '';
		for (const file of files) {
			try {
				const result = parseSongFile(file.name, await file.text());
				addParsed(result.songs, result.errors);
			} catch {
				problems = [...problems, `${file.name}: could not be read.`];
			}
		}
	}

	function addPasted() {
		if (!pasted.trim()) return;
		error = '';
		message = '';
		const result = parseSongFile('Pasted song.txt', pasted);
		addParsed(result.songs, result.errors);
		pasted = '';
	}

	function loadStarterHymns() {
		error = '';
		message = '';
		const queued = new Set(candidates.map((c) => normalizeSongTitle(c.song.title)));
		const toAdd = STARTER_HYMNS.filter((song) => !queued.has(normalizeSongTitle(song.title)));
		if (toAdd.length === 0) {
			message = 'All starter hymns are already in the review list below.';
			return;
		}
		addParsed(toAdd, []);
	}

	function setAll(selected: boolean) {
		candidates = candidates.map((c) => ({ ...c, selected }));
	}

	function clearAll() {
		candidates = [];
		problems = [];
	}

	async function importSelected() {
		const api = tryElectron();
		if (!api) {
			error = 'Run the desktop app to import songs.';
			return;
		}
		const chosen = candidates.filter((c) => c.selected);
		if (chosen.length === 0 || isBusy) return;
		isBusy = true;
		error = '';
		message = '';
		let done = 0;
		const failed: string[] = [];
		for (const { song } of chosen) {
			progress = `Importing ${done + failed.length + 1} of ${chosen.length}…`;
			try {
				await api.db.songs.create({
					title: song.title,
					author: song.author,
					copyright: song.copyright,
					ccli_number: song.ccli_number,
					key: song.key,
					raw_lyrics: song.sections.map((s) => s.lyrics).join('\n\n'),
					sections: song.sections.map((s, i) => ({
						section_type: s.section_type,
						section_label: s.section_label,
						sequence_order: i,
						lyrics: s.lyrics
					}))
				});
				existingTitles.add(normalizeSongTitle(song.title));
				done += 1;
			} catch {
				failed.push(song.title);
			}
		}
		progress = '';
		isBusy = false;
		candidates = candidates.filter((c) => !c.selected || failed.includes(c.song.title));
		if (failed.length > 0) {
			error = `Imported ${done}. Could not import: ${failed.slice(0, 5).join(', ')}${failed.length > 5 ? '…' : ''}.`;
		} else {
			message = `Imported ${done} ${done === 1 ? 'song' : 'songs'}.`;
		}
	}
</script>

<div class="flex h-full flex-col">
	<ToastRelay {error} {message} />

	<header class="ds-page-header">
		<div class="min-w-0 flex-1">
			<h2 class="text-headline font-bold tracking-tight text-ink">Import songs</h2>
			<p class="mt-0.5 text-label text-ink-muted">
				Import CCLI SongSelect (.usr / .txt), OpenLP / OpenLyrics XML, ChordPro, pasted lyrics, or
				public-domain starter hymns.
			</p>
		</div>
		<div class="flex flex-wrap gap-2">
			<Button variant="neutral" onclick={() => goto(resolve('songs'))}>Back to songs</Button>
		</div>
	</header>

	<div class="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
		<div class="mx-auto flex w-full max-w-6xl flex-col gap-5">
			<div class="grid gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
				<section class="ds-card flex flex-col gap-4 p-5" aria-labelledby="import-files-title">
					<div>
						<h3 id="import-files-title" class="text-title font-semibold text-ink">
							1. Choose files or paste lyrics
						</h3>
						<p class="mt-0.5 text-label text-ink-muted">
							Supports SongSelect (.usr, .txt), OpenLyrics (.xml), ChordPro (.cho, .chordpro, .pro),
							and multi-song text separated by <code>---</code>.
						</p>
					</div>

					<label class="flex flex-col gap-1.5 text-label font-medium text-ink">
						Song files
						<input
							type="file"
							multiple
							accept=".xml,.usr,.txt,.cho,.crd,.chopro,.chordpro,.pro,text/plain,text/xml,application/xml"
							onchange={onFiles}
							class="block w-full rounded-md border border-control-border bg-bg p-1.5 text-label text-ink-muted file:mr-3 file:cursor-pointer file:rounded file:border file:border-control-border file:bg-surface-raised file:px-3 file:py-1.5 file:text-label file:font-semibold file:text-ink hover:file:bg-surface"
						/>
					</label>

					<label class="flex flex-col gap-1.5 text-label font-medium text-ink">
						Paste lyrics or SongSelect text
						<span class="font-normal text-ink-muted">
							Put the title on line 1, a blank line between stanzas, and <code>---</code> between multiple
							songs.
						</span>
						<textarea
							rows="5"
							bind:value={pasted}
							placeholder="Title on the first line&#10;&#10;Verse 1&#10;Lyrics here..."
							class="rounded-md border border-control-border bg-bg p-2.5 text-body text-ink placeholder:text-ink-muted/60"
						></textarea>
					</label>

					<div class="flex items-center justify-end gap-2">
						<Button variant="neutral" onclick={addPasted} disabled={!pasted.trim() || isBusy}>
							<Icon name="plus" size={15} />
							Add pasted lyrics
						</Button>
					</div>
				</section>

				<section
					class="ds-card flex flex-col justify-between gap-4 p-5"
					aria-labelledby="starter-hymns-title"
				>
					<div class="flex flex-col gap-2">
						<div class="flex items-start justify-between gap-2">
							<h3 id="starter-hymns-title" class="text-title font-semibold text-ink">
								Public-domain starter hymns
							</h3>
							<span class="ds-pill tone-ready shrink-0 tabular-nums">
								{availableStarterCount} of {STARTER_HYMNS.length} new
							</span>
						</div>
						<p class="text-body text-ink-muted">
							Load 30 classic hymns bundled offline with clean verse/chorus sections—nothing is
							saved until you review and confirm import.
						</p>
						<p class="text-label text-ink-muted">
							Copyrighted modern worship songs aren’t bundled for licensing reasons; bring those in
							with CCLI SongSelect (.usr / .txt) or pasted lyrics on the left.
						</p>
					</div>
					<div class="flex flex-wrap items-center gap-2 border-t border-border pt-3">
						<Button variant="neutral" onclick={loadStarterHymns} disabled={isBusy}>
							<Icon name="book-open" size={15} />
							Load {STARTER_HYMNS.length} starter hymns
						</Button>
					</div>
				</section>
			</div>

			{#if problems.length > 0}
				<section class="ds-card p-4" aria-live="polite">
					<h3 class="text-title font-semibold text-ink">Skipped</h3>
					<ul class="mt-2 list-disc pl-5 text-label text-ink-muted">
						{#each problems.slice(0, 20) as problem, i (i)}
							<li>{problem}</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if candidates.length > 0}
				<section class="ds-card flex flex-col gap-3 p-5" aria-labelledby="review-import-title">
					<div class="flex flex-wrap items-center justify-between gap-3">
						<div class="flex flex-wrap items-center gap-2">
							<h3 id="review-import-title" class="text-title font-semibold text-ink">2. Review</h3>
							<span class="ds-pill tone-primary tabular-nums">
								{selectedCount} of {candidates.length} selected
							</span>
							{#if duplicateCount > 0}
								<span class="ds-pill tone-ready tabular-nums">
									{duplicateCount} already in library or repeated
								</span>
							{/if}
						</div>
						<div class="flex flex-wrap gap-2">
							<Button size="sm" variant="neutral" onclick={() => setAll(true)} disabled={isBusy}>
								Select all
							</Button>
							<Button size="sm" variant="neutral" onclick={() => setAll(false)} disabled={isBusy}>
								Select none
							</Button>
							<Button size="sm" variant="neutral" onclick={clearAll} disabled={isBusy}>
								Clear list
							</Button>
						</div>
					</div>

					<ul
						class="flex max-h-96 flex-col divide-y divide-border overflow-y-auto rounded-md border border-border"
					>
						{#each candidates as candidate, i (i)}
							<li class="px-3 py-2.5 hover:bg-bg/60">
								<label class="flex cursor-pointer items-start gap-3">
									<input
										type="checkbox"
										bind:checked={candidate.selected}
										disabled={isBusy}
										class="mt-1"
									/>
									<span class="min-w-0 flex-1">
										<span class="flex flex-wrap items-center gap-2">
											<span class="truncate font-medium text-ink">{candidate.song.title}</span>
											{#if candidate.song.key}
												<span
													class="rounded bg-bg px-1.5 py-0.5 text-label font-medium text-ink-muted"
												>
													{candidate.song.key}
												</span>
											{/if}
											{#if candidate.song.ccli_number}
												<span
													class="rounded bg-bg px-1.5 py-0.5 text-label text-ink-muted tabular-nums"
												>
													CCLI #{candidate.song.ccli_number}
												</span>
											{/if}
											{#if candidate.duplicate}
												<span class="ds-pill tone-ready">Duplicate</span>
											{/if}
										</span>
										<span class="mt-0.5 block truncate text-label text-ink-muted">
											{candidate.song.sections.length}
											{candidate.song.sections.length === 1 ? 'section' : 'sections'} ·
											{candidate.song.source}
											{#if candidate.song.author}· {candidate.song.author}{/if}
										</span>
									</span>
								</label>
							</li>
						{/each}
					</ul>

					<div class="flex flex-wrap items-center justify-between gap-3 pt-1">
						<div class="flex items-center gap-3">
							<Button
								variant="primary"
								onclick={importSelected}
								disabled={selectedCount === 0 || isBusy}
							>
								<Icon name="upload" size={15} />
								Import {selectedCount}
								{selectedCount === 1 ? 'song' : 'songs'}
							</Button>
							{#if progress}<span class="text-label text-ink-muted" role="status">
									{progress}
								</span>{/if}
						</div>
					</div>
				</section>
			{/if}
		</div>
	</div>
</div>
