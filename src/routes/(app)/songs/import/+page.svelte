<script lang="ts">
	import { onMount } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { tryElectron } from '#lib/electron.ts';
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import ToastRelay from '#lib/components/ToastRelay.svelte';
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
		const result = parseSongFile('Pasted song.txt', pasted);
		addParsed(result.songs, result.errors);
		pasted = '';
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
				Bring in songs from OpenLP or any OpenLyrics export, ChordPro, or plain text files.
			</p>
		</div>
		<div class="flex flex-wrap gap-2">
			<Button variant="neutral" onclick={() => goto(resolve('songs'))}>Back to songs</Button>
		</div>
	</header>

	<div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
		<section class="ds-card flex flex-col gap-3 p-4">
			<h3 class="text-title font-semibold text-ink">1. Choose files</h3>
			<label class="flex flex-col gap-1 text-label text-ink-muted">
				Song files (.xml, .txt, .cho, .chordpro, .pro)
				<input
					type="file"
					multiple
					accept=".xml,.txt,.cho,.crd,.chopro,.chordpro,.pro,text/plain,text/xml,application/xml"
					onchange={onFiles}
					class="text-ink"
				/>
			</label>
			<label class="flex flex-col gap-1 text-label text-ink-muted">
				Or paste lyrics. Put the title on the first line, a blank line between stanzas, and
				<code>---</code> between songs.
				<textarea
					rows="6"
					bind:value={pasted}
					class="rounded-md border border-control-border bg-surface-raised p-2 text-body text-ink"
				></textarea>
			</label>
			<div>
				<Button variant="neutral" onclick={addPasted} disabled={!pasted.trim()}>
					<Icon name="plus" size={15} />
					Add pasted lyrics
				</Button>
			</div>
		</section>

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
			<section class="ds-card flex flex-col gap-3 p-4">
				<div class="flex flex-wrap items-center gap-2">
					<h3 class="text-title font-semibold text-ink">2. Review</h3>
					<span class="ds-pill tone-primary">{selectedCount} of {candidates.length} selected</span>
					{#if duplicateCount > 0}
						<span class="ds-pill tone-ready">
							{duplicateCount} already in library or repeated
						</span>
					{/if}
				</div>
				<div class="flex flex-wrap gap-2">
					<Button variant="neutral" onclick={() => setAll(true)}>Select all</Button>
					<Button variant="neutral" onclick={() => setAll(false)}>Select none</Button>
					<Button variant="neutral" onclick={clearAll}>Clear list</Button>
				</div>
				<ul class="flex max-h-96 flex-col divide-y divide-border overflow-y-auto">
					{#each candidates as candidate, i (i)}
						<li class="py-2">
							<label class="flex items-start gap-3">
								<input type="checkbox" bind:checked={candidate.selected} class="mt-1" />
								<span class="min-w-0 flex-1">
									<span class="block truncate font-medium text-ink">{candidate.song.title}</span>
									<span class="block text-label text-ink-muted">
										{candidate.song.sections.length} sections · {candidate.song.source}
										{#if candidate.song.author}· {candidate.song.author}{/if}
										{#if candidate.duplicate}· duplicate title{/if}
									</span>
								</span>
							</label>
						</li>
					{/each}
				</ul>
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
					{#if progress}<span class="text-label text-ink-muted" role="status">{progress}</span>{/if}
				</div>
			</section>
		{/if}
	</div>
</div>
