<script lang="ts">
	import { onMount } from 'svelte';
	import { tryElectron } from '#lib/electron.ts';
	import { serviceStore } from '#lib/stores/service.svelte.ts';
	import { basenameFromPath } from '#lib/utils/file-path.ts';
	import { toMediaUrl } from '#lib/utils/media-url.ts';
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import ToastRelay from '#lib/components/ToastRelay.svelte';
	import type { MediaItem, SubtitlePosition, VideoFit } from '#lib/types.ts';

	let mediaItems = $state<MediaItem[]>([]);
	let verifying = $state<Record<string, boolean>>({});
	let missing = $state<Record<string, boolean>>({});
	let brokenThumbnails = $state<Record<string, boolean>>({});
	let message = $state('');
	let error = $state('');
	let isAdding = $state(false);
	let addingToServiceId = $state<string | null>(null);
	let pendingRemoveId = $state<string | null>(null);
	let removingId = $state<string | null>(null);
	let searchQuery = $state('');
	let typeFilter = $state<'all' | 'image' | 'video' | 'audio'>('all');
	let sortMode = $state<'name' | 'type' | 'recent'>('name');

	// Subtitle editing state
	let editingSubtitleId = $state<string | null>(null);
	let subtitleFile = $state<string>('');
	let subtitleOffset = $state<number>(0);
	let subtitlePosition = $state<SubtitlePosition>('bottom');
	let isSavingSubtitle = $state<Record<string, boolean>>({});
	let isPickingSubtitle = $state<Record<string, boolean>>({});
	const filteredMediaItems = $derived(
		[
			...mediaItems.filter((item) => {
				const query = searchQuery.trim().toLowerCase();
				const matchesType = typeFilter === 'all' || item.media_type === typeFilter;
				const matchesQuery =
					query.length === 0 ||
					[item.name, item.file_path, item.subtitle_source_path, item.subtitle_path]
						.filter(Boolean)
						.some((value) => value!.toLowerCase().includes(query));
				return matchesType && matchesQuery;
			})
		].sort((a, b) => {
			if (sortMode === 'recent') return b.created_at - a.created_at;
			if (sortMode === 'type') {
				const typeCompare = a.media_type.localeCompare(b.media_type);
				return typeCompare || a.name.localeCompare(b.name);
			}
			return a.name.localeCompare(b.name);
		})
	);

	onMount(async () => {
		await loadMedia();
	});

	async function loadMedia() {
		const api = tryElectron();
		if (!api) {
			error = 'Media library is only available in the desktop app.';
			return;
		}
		try {
			mediaItems = await api.db.media.list();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not load the media library.';
		}
	}

	async function addMedia() {
		const api = tryElectron();
		error = '';
		message = '';
		if (!api) {
			error = 'Run the desktop app to add local media files.';
			return;
		}
		isAdding = true;
		try {
			const filePath = await api.media.pickFile({ kind: 'media' });
			if (!filePath) return;
			const item = await api.db.media.add(filePath);
			await loadMedia();
			message = `Added ${item.name}.`;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not add that media file.';
		} finally {
			isAdding = false;
		}
	}

	async function verifyMedia(item: MediaItem) {
		const api = tryElectron();
		error = '';
		if (!api) {
			error = 'Run the desktop app to verify local media files.';
			return;
		}
		verifying[item.id] = true;
		try {
			const result = await api.db.media.verify(item.id);
			missing[item.id] = !result.exists;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not verify that media file.';
		} finally {
			verifying[item.id] = false;
		}
	}

	async function relinkMedia(item: MediaItem) {
		const api = tryElectron();
		error = '';
		message = '';
		if (!api) {
			error = 'Run the desktop app to relink local media files.';
			return;
		}
		try {
			const filePath = await api.media.pickFile({ kind: 'media' });
			if (!filePath) return;
			const updated = await api.db.media.relink(item.id, filePath);
			missing[item.id] = false;
			await loadMedia();
			message = `Relinked ${updated.name}. Services using this media were updated.`;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not relink that media file.';
		}
	}

	async function addToService(item: MediaItem) {
		if (addingToServiceId === item.id) return;
		error = '';
		message = '';
		addingToServiceId = item.id;
		try {
			await serviceStore.addMediaToService(item);
			message = `Added ${item.name} to the current service.`;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not add media to service.';
		} finally {
			addingToServiceId = null;
		}
	}

	async function removeMedia(item: MediaItem) {
		if (removingId === item.id || pendingRemoveId !== item.id) return;
		const api = tryElectron();
		error = '';
		message = '';
		if (!api) {
			error = 'Run the desktop app to remove media files.';
			return;
		}
		removingId = item.id;
		try {
			await api.db.media.delete(item.id);
			pendingRemoveId = null;
			await loadMedia();
			message = `Removed ${item.name} from the media library.`;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not remove that media file.';
		} finally {
			removingId = null;
		}
	}

	// Subtitle functions
	function startEditSubtitle(item: MediaItem) {
		editingSubtitleId = item.id;
		subtitleFile = item.subtitle_source_path ?? item.subtitle_path ?? '';
		subtitleOffset = item.subtitle_offset_ms ?? 0;
		subtitlePosition = item.subtitle_position ?? 'bottom';
	}

	function cancelEditSubtitle() {
		editingSubtitleId = null;
		subtitleFile = '';
		subtitleOffset = 0;
		subtitlePosition = 'bottom';
	}

	async function pickSubtitleFile(item: MediaItem) {
		const api = tryElectron();
		if (!api) {
			error = 'Run the desktop app to pick subtitle files.';
			return;
		}
		isPickingSubtitle[item.id] = true;
		try {
			const filePath = await api.db.media.pickSubtitleFile();
			if (filePath) {
				subtitleFile = filePath;
			}
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not pick subtitle file.';
		} finally {
			isPickingSubtitle[item.id] = false;
		}
	}

	async function saveSubtitleSettings(item: MediaItem): Promise<MediaItem | null> {
		const api = tryElectron();
		if (!api) {
			error = 'Run the desktop app to save subtitle settings.';
			return null;
		}
		isSavingSubtitle[item.id] = true;
		try {
			const updated = await api.db.media.setSubtitle(item.id, {
				subtitlePath: subtitleFile || null,
				subtitleSourcePath: subtitleFile || null,
				subtitleOffsetMs: subtitleOffset,
				subtitlePosition: subtitlePosition
			});
			await loadMedia();
			await serviceStore.refreshCurrentService();
			await serviceStore.republishLiveMedia(item.id);
			return updated;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not save subtitle settings.';
			return null;
		} finally {
			isSavingSubtitle[item.id] = false;
		}
	}

	async function saveSubtitle(item: MediaItem) {
		const updated = await saveSubtitleSettings(item);
		if (!updated) return;
		message = `Subtitle settings saved for ${item.name}.`;
		cancelEditSubtitle();
	}

	async function testSubtitleInService(item: MediaItem) {
		if (!serviceStore.currentService) {
			error = 'Open or create a service before testing media in the runner.';
			return;
		}
		const updated = await saveSubtitleSettings(item);
		if (!updated) return;
		await serviceStore.addMediaToService(updated);
		message = `Added ${updated.name} to the current service with subtitle settings.`;
		cancelEditSubtitle();
	}

	async function clearSubtitle(item: MediaItem) {
		const api = tryElectron();
		if (!api) {
			error = 'Run the desktop app to clear subtitle settings.';
			return;
		}
		try {
			await api.db.media.setSubtitle(item.id, {
				subtitlePath: null,
				subtitleSourcePath: null,
				subtitleOffsetMs: 0,
				subtitlePosition: 'bottom'
			});
			await loadMedia();
			await serviceStore.refreshCurrentService();
			await serviceStore.republishLiveMedia(item.id);
			message = `Subtitle cleared for ${item.name}.`;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not clear subtitle.';
		}
	}

	function formatOffset(ms: number): string {
		const sign = ms >= 0 ? '+' : '-';
		const seconds = Math.abs(ms) / 1000;
		return `${sign}${seconds.toFixed(1)}s`;
	}

	function mediaTypeIcon(type: MediaItem['media_type']) {
		if (type === 'image') return 'image' as const;
		if (type === 'video') return 'film' as const;
		return 'volume' as const;
	}

	async function saveVideoFit(item: MediaItem, fit: VideoFit) {
		const api = tryElectron();
		if (!api) {
			error = 'Run the desktop app to change video fit.';
			return;
		}
		try {
			await api.db.media.setVideoFit(item.id, fit);
			await loadMedia();
			await serviceStore.refreshCurrentService();
			await serviceStore.republishLiveMedia(item.id);
			message = `Video fit for ${item.name} set to ${fit}.`;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not save video fit.';
		}
	}
</script>

<div class="flex h-full min-h-0 flex-col">
	<ToastRelay {error} {message} />

	<header class="ds-page-header">
		<div class="min-w-0 flex-1">
			<div class="flex flex-wrap items-center gap-2.5">
				<h2 class="text-headline font-bold tracking-tight text-ink">Media library</h2>
				<span class="ds-pill tone-primary tabular-nums">{mediaItems.length} files</span>
			</div>
			<p class="mt-0.5 text-label text-ink-muted">
				Reuse local images, videos, and audio across services and inspect broken links before
				Sunday.
			</p>
		</div>
		<Button variant="primary" onclick={addMedia} disabled={isAdding}>
			<Icon name="plus" size={15} />
			{isAdding ? 'Adding…' : 'Add media'}
		</Button>
	</header>

	<div class="flex-1 overflow-auto p-6">
		<div class="mx-auto max-w-5xl">
			<div class="ds-card mb-5 grid gap-3 p-4 lg:grid-cols-[minmax(0,1fr)_160px_180px]">
				<label class="ds-field min-w-0">
					<span class="flex items-center gap-1.5">
						<Icon name="search" size={13} class="text-ink-muted" />
						Search media
					</span>
					<input
						placeholder="Search name, path, or subtitle file"
						bind:value={searchQuery}
						class="min-w-0"
					/>
				</label>
				<label class="ds-field min-w-0">
					<span>Type</span>
					<select bind:value={typeFilter} class="min-w-0">
						<option value="all">All types</option>
						<option value="image">Images</option>
						<option value="video">Videos</option>
						<option value="audio">Audio</option>
					</select>
				</label>
				<label class="ds-field min-w-0">
					<span>Sort</span>
					<select bind:value={sortMode} class="min-w-0">
						<option value="name">Name</option>
						<option value="type">Type</option>
						<option value="recent">Recently added</option>
					</select>
				</label>
				<p class="text-label text-ink-muted tabular-nums lg:col-span-3">
					Showing {filteredMediaItems.length} of {mediaItems.length} media item{mediaItems.length ===
					1
						? ''
						: 's'}.
				</p>
			</div>

			{#if mediaItems.length === 0}
				<div class="ds-empty-state-wrap">
					<div class="ds-empty-state">
						<div class="mb-2 flex justify-center text-ink-muted">
							<Icon name="film" size={28} />
						</div>
						<h3>No media saved yet</h3>
						<p>
							Add local images, videos, or audio files before Sunday so missing files are easier to
							catch.
						</p>
						<div class="ds-empty-state-actions">
							<Button variant="primary" onclick={addMedia} disabled={isAdding}>
								<Icon name="plus" size={15} />
								{isAdding ? 'Adding…' : 'Add media'}
							</Button>
						</div>
					</div>
				</div>
			{:else if filteredMediaItems.length === 0}
				<div class="ds-empty-state-wrap">
					<div class="ds-empty-state">
						<h3>No media matches</h3>
						<p>Adjust the search or type filter to show more media.</p>
					</div>
				</div>
			{:else}
				<div class="grid gap-3">
					{#each filteredMediaItems as item (item.id)}
						<section class="ds-card p-4">
							<div class="flex flex-wrap items-start justify-between gap-4">
								<div class="flex min-w-0 flex-1 items-start gap-3.5">
									<div
										class="flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-bg text-ink-muted"
									>
										{#if item.media_type === 'image' && !brokenThumbnails[item.id] && !missing[item.id]}
											<img
												src={toMediaUrl(item.file_path)}
												alt={item.name}
												class="h-full w-full object-cover"
												onerror={() => {
													brokenThumbnails[item.id] = true;
												}}
											/>
										{:else}
											<Icon name={mediaTypeIcon(item.media_type)} size={20} />
										{/if}
									</div>
									<div class="min-w-0 flex-1">
										<div class="flex flex-wrap items-center gap-2">
											<h3 class="truncate text-title font-bold text-ink">{item.name}</h3>
											<span class="ds-pill uppercase">{item.media_type}</span>
										</div>
										<p class="mt-1 truncate text-label text-ink-muted" title={item.file_path}>
											{item.file_path}
										</p>
										{#if missing[item.id]}
											<p
												class="mt-2 rounded-md border border-danger/35 bg-danger-soft px-2.5 py-1.5 text-label text-danger"
											>
												Missing file. Use Relink to point to the moved file before service.
											</p>
										{/if}
										{#if item.subtitle_path}
											<p class="mt-2 text-label text-ink-muted tabular-nums">
												Subtitle: {basenameFromPath(
													item.subtitle_source_path ?? item.subtitle_path
												)}
												({formatOffset(item.subtitle_offset_ms)}, {item.subtitle_position})
											</p>
										{/if}
										{#if item.media_type === 'video'}
											<div class="mt-2.5 flex flex-wrap items-center gap-2">
												<label for={`video-fit-${item.id}`} class="text-label text-ink-muted">
													Video fit
												</label>
												<select
													id={`video-fit-${item.id}`}
													class="rounded-md border border-border bg-bg px-2.5 py-1 text-label text-ink"
													value={item.video_fit ?? 'contain'}
													onchange={(e) => {
														saveVideoFit(
															item,
															(e.currentTarget as HTMLSelectElement).value as VideoFit
														);
													}}
												>
													<option value="contain">Letterbox (keep aspect)</option>
													<option value="cover">Fill screen (crop)</option>
													<option value="stretch">Stretch to fill</option>
												</select>
											</div>
										{/if}
									</div>
								</div>
								<div class="flex flex-wrap gap-2">
									<Button
										variant="neutral"
										size="sm"
										onclick={() => verifyMedia(item)}
										disabled={verifying[item.id]}
									>
										<Icon name="check" size={14} />
										{verifying[item.id] ? 'Checking…' : 'Verify file'}
									</Button>
									<Button variant="neutral" size="sm" onclick={() => relinkMedia(item)}>
										<Icon name="link" size={14} />
										Relink
									</Button>
									<Button
										variant="neutral"
										size="sm"
										onclick={() => addToService(item)}
										disabled={!serviceStore.currentService || addingToServiceId === item.id}
									>
										<Icon name="plus" size={14} />
										Add to service
									</Button>
									<Button
										variant="danger"
										size="sm"
										onclick={() => (pendingRemoveId = item.id)}
										disabled={removingId === item.id}
									>
										<Icon name="trash" size={14} />
										Remove
									</Button>
								</div>
							</div>

							{#if pendingRemoveId === item.id}
								<div role="alert" class="ds-confirm-bar mt-3">
									<p class="min-w-0 flex-1 text-body text-ink">
										Remove "{item.name}" from the media library? Items already placed in services
										stay linked to their existing slide data.
									</p>
									<Button
										variant="danger"
										size="sm"
										onclick={() => removeMedia(item)}
										disabled={removingId === item.id}
									>
										{removingId === item.id ? 'Removing…' : 'Confirm remove'}
									</Button>
									<Button
										variant="neutral"
										size="sm"
										onclick={() => (pendingRemoveId = null)}
										disabled={removingId === item.id}
									>
										Cancel
									</Button>
								</div>
							{/if}

							{#if editingSubtitleId === item.id}
								<div class="mt-4 space-y-3 border-t border-border pt-4">
									<h4 class="text-label font-semibold text-ink uppercase">Subtitle Settings</h4>
									<div class="flex flex-wrap items-end gap-3">
										<div class="min-w-[200px] flex-1">
											<label
												for={`subtitle-file-${item.id}`}
												class="mb-1 block text-label text-ink-muted"
											>
												Subtitle File (.vtt or .srt)
											</label>
											<div class="flex flex-wrap gap-2">
												<input
													type="text"
													id={`subtitle-file-${item.id}`}
													class="min-w-0 flex-1 rounded-md border border-border bg-bg px-3 py-2 text-body text-ink"
													value={subtitleFile}
													placeholder="No subtitle file selected"
													readonly
												/>
												<Button
													variant="neutral"
													onclick={() => pickSubtitleFile(item)}
													disabled={isPickingSubtitle[item.id]}
												>
													{isPickingSubtitle[item.id] ? 'Picking...' : 'Choose File'}
												</Button>
												{#if subtitleFile}
													<Button
														variant="neutral"
														onclick={() => {
															subtitleFile = '';
														}}
													>
														Clear
													</Button>
												{/if}
											</div>
										</div>
										<div class="w-44">
											<label
												for={`subtitle-offset-${item.id}`}
												class="mb-1 block text-label text-ink-muted"
											>
												Offset (ms)
											</label>
											<input
												id={`subtitle-offset-${item.id}`}
												type="number"
												class="w-full rounded-md border border-border bg-bg px-3 py-2 text-body text-ink tabular-nums"
												value={subtitleOffset}
												oninput={(e) => {
													subtitleOffset = Number((e.currentTarget as HTMLInputElement).value);
												}}
												step={100}
												min={-30000}
												max={30000}
											/>
										</div>
										<div class="w-36">
											<label
												for={`subtitle-position-${item.id}`}
												class="mb-1 block text-label text-ink-muted"
											>
												Position
											</label>
											<select
												id={`subtitle-position-${item.id}`}
												class="w-full rounded-md border border-border bg-bg px-3 py-2 text-body text-ink"
												value={subtitlePosition}
												onchange={(e) => {
													subtitlePosition = (e.currentTarget as HTMLSelectElement)
														.value as SubtitlePosition;
												}}
											>
												<option value="top">Top</option>
												<option value="middle">Middle</option>
												<option value="bottom">Bottom</option>
											</select>
										</div>
									</div>
									<div class="flex flex-wrap gap-2">
										<Button
											variant="primary"
											onclick={() => saveSubtitle(item)}
											disabled={isSavingSubtitle[item.id]}
										>
											{isSavingSubtitle[item.id] ? 'Saving...' : 'Save Subtitle'}
										</Button>
										<Button
											variant="neutral"
											onclick={() => testSubtitleInService(item)}
											disabled={!serviceStore.currentService || isSavingSubtitle[item.id]}
										>
											Save and add to service
										</Button>
										<Button variant="neutral" onclick={cancelEditSubtitle}>Cancel</Button>
									</div>
								</div>
							{:else if item.subtitle_path}
								<div class="mt-3 flex flex-wrap gap-2">
									<Button variant="neutral" size="sm" onclick={() => startEditSubtitle(item)}>
										Edit Subtitle
									</Button>
									<Button variant="danger" size="sm" onclick={() => clearSubtitle(item)}>
										Clear Subtitle
									</Button>
								</div>
							{:else}
								<div class="mt-3">
									<Button variant="neutral" size="sm" onclick={() => startEditSubtitle(item)}>
										Add Subtitle
									</Button>
								</div>
							{/if}
						</section>
					{/each}
				</div>
			{/if}
		</div>
	</div>
</div>
