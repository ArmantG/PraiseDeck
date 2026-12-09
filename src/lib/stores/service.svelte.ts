import { tryElectron } from '#lib/electron.ts';
import { outputStore } from '#lib/output/state.svelte.ts';
import type {
	BibleSearchResult,
	MediaItem,
	OutputMode,
	Service,
	ServiceItem,
	Slide,
	SlideGroup,
	Song,
	SongSection,
	Theme
} from '#lib/types.ts';
import {
	arrangeSections,
	generateSlidesFromSong,
	parseArrangement,
	createImageSlide,
	createVideoSlide,
	createAudioSlide
} from '#lib/utils/slides.ts';
import { slidesFromSlideGroup } from '#lib/utils/slide-groups.ts';
import { cloneSlideForIpc } from '#lib/utils/ipc-slide.ts';

const SESSION_KEY = 'praisedeck:last-session';

interface SavedSession {
	serviceId: string;
	selectedItemId: string | null;
	selectedSlideIndex: number;
	liveItemId: string | null;
	liveSlideIndex: number;
	savedAt: number;
}

function parseCustomData(value: string | null): Record<string, unknown> | null {
	if (!value) return null;
	try {
		const parsed = JSON.parse(value);
		return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
			? (parsed as Record<string, unknown>)
			: null;
	} catch {
		return null;
	}
}

function resolveTheme(
	themes: Theme[],
	preferredThemeId: string | null | undefined,
	type: Theme['type']
): Theme | null {
	const preferred = preferredThemeId ? themes.find((theme) => theme.id === preferredThemeId) : null;
	return (
		preferred ??
		themes.find((theme) => theme.type === type && theme.is_default === 1) ??
		themes.find((theme) => theme.type === type) ??
		null
	);
}

/** Section labels of a song item, in natural order (live library song or saved snapshot). */
export function songSectionLabels(item: ServiceItem): string[] {
	const sections: Partial<SongSection>[] = item.song
		? item.song.sections
		: Array.isArray(parseCustomData(item.snapshot_data)?.sections)
			? (parseCustomData(item.snapshot_data)!.sections as Partial<SongSection>[])
			: [];
	return sections.map(
		(section, i) => section?.section_label || section?.section_type || `Section ${i + 1}`
	);
}

export function generateItemSlides(item: ServiceItem, themes: Theme[]): Slide[] {
	switch (item.item_type) {
		case 'song': {
			const lyricTheme = resolveTheme(
				themes,
				item.theme_id ?? item.song?.preferred_theme_id,
				'lyrics'
			);
			const arrangement = parseArrangement(item.custom_data);
			if (item.song) {
				return generateSlidesFromSong(
					{ title: item.song.title, sections: arrangeSections(item.song.sections, arrangement) },
					'auto',
					lyricTheme
				);
			}
			const snapshot = parseCustomData(item.snapshot_data);
			if (!Array.isArray(snapshot?.sections)) return [];
			const sections = (snapshot.sections as (Partial<SongSection> | null)[]).flatMap((section) => {
				if (typeof section?.lyrics !== 'string') return [];
				return [
					{
						lyrics: section.lyrics,
						section_type: section.section_type ?? 'verse',
						section_label: typeof section.section_label === 'string' ? section.section_label : null
					} as const
				];
			});
			const title =
				typeof snapshot.title === 'string' ? snapshot.title : (item.snapshot_title ?? '');
			return generateSlidesFromSong(
				{ title, sections: arrangeSections(sections, arrangement) },
				'auto',
				lyricTheme
			);
		}
		case 'image': {
			const data = parseCustomData(item.custom_data);
			return [createImageSlide(String(data?.filePath ?? ''), item.snapshot_title ?? undefined)];
		}
		case 'video': {
			const data = parseCustomData(item.custom_data);
			return [
				createVideoSlide(
					String(data?.filePath ?? ''),
					item.snapshot_title ?? undefined,
					{
						subtitlePath: typeof data?.subtitlePath === 'string' ? data.subtitlePath : undefined,
						subtitleSourcePath:
							typeof data?.subtitleSourcePath === 'string' ? data.subtitleSourcePath : undefined,
						subtitleOffsetMs:
							typeof data?.subtitleOffsetMs === 'number' ? data.subtitleOffsetMs : undefined,
						subtitlePosition:
							data?.subtitlePosition === 'top' ||
							data?.subtitlePosition === 'middle' ||
							data?.subtitlePosition === 'bottom'
								? data.subtitlePosition
								: undefined
					},
					data?.videoFit === 'cover' || data?.videoFit === 'stretch' ? data.videoFit : undefined
				)
			];
		}
		case 'audio': {
			const data = parseCustomData(item.custom_data);
			return [createAudioSlide(String(data?.filePath ?? ''), item.snapshot_title ?? undefined)];
		}
		case 'slide_group': {
			const data = parseCustomData(item.custom_data);
			if (Array.isArray(data?.slides)) {
				return data.slides as Slide[];
			}
			return [{ type: 'text', body: item.snapshot_title ?? '', title: item.snapshot_title ?? '' }];
		}
		case 'bible': {
			const data = parseCustomData(item.custom_data);
			if (Array.isArray(data?.slides)) {
				return data.slides as Slide[];
			}
			return [{ type: 'bible', body: item.snapshot_title ?? '', title: item.snapshot_title ?? '' }];
		}
		default:
			return [{ type: 'text', body: item.snapshot_title ?? '', title: item.snapshot_title ?? '' }];
	}
}

class ServiceStore {
	currentService = $state<Service | null>(null);
	items = $state<ServiceItem[]>([]);
	selectedItemId = $state<string | null>(null);
	selectedSlideIndex = $state(0);
	liveItemId = $state<string | null>(null);
	liveSlideIndex = $state(0);
	/** Rehearsal: the cue position moves, but nothing is sent to the projector. */
	rehearsing = $state(false);
	private realCursor: { itemId: string | null; index: number } | null = null;
	isLoading = $state(false);

	private themes = $state<Theme[]>([]);
	private themesVersion = $state(0);
	private slidesCache = new Map<string, Slide[]>();
	private restorePromise: Promise<boolean> | null = null;
	private serviceRevision = 0;
	private publishEpoch = 0;
	private liveAction = Promise.resolve();

	get selectedItem(): ServiceItem | null {
		return this.items.find((i) => i.id === this.selectedItemId) ?? null;
	}

	get liveItem(): ServiceItem | null {
		return this.items.find((i) => i.id === this.liveItemId) ?? null;
	}

	isItemLive(itemId: string): boolean {
		return this.liveItemId === itemId || (this.rehearsing && this.realCursor?.itemId === itemId);
	}

	get selectedSlides(): Slide[] {
		if (!this.selectedItem) return [];
		return this.getItemSlides(this.selectedItem);
	}

	get liveSlides(): Slide[] {
		if (!this.liveItem) return [];
		return this.getItemSlides(this.liveItem);
	}

	get currentSelectedSlide(): Slide | null {
		const slides = this.selectedSlides;
		if (slides.length === 0) return null;
		return slides[Math.min(this.selectedSlideIndex, slides.length - 1)];
	}

	get currentLiveSlide(): Slide | null {
		const slides = this.liveSlides;
		if (slides.length === 0) return null;
		return slides[Math.min(this.liveSlideIndex, slides.length - 1)];
	}

	get nextSlide(): Slide | null {
		// Next slide within current live item
		const liveSlides = this.liveSlides;
		if (this.liveItemId && this.liveSlideIndex < liveSlides.length - 1) {
			return liveSlides[this.liveSlideIndex + 1];
		}
		// Next item's first slide
		if (this.liveItemId) {
			const liveIdx = this.items.findIndex((i) => i.id === this.liveItemId);
			if (liveIdx >= 0) {
				for (const nextItem of this.items.slice(liveIdx + 1)) {
					const slide = this.getItemSlides(nextItem)[0];
					if (slide) return slide;
				}
			}
		}
		// If nothing is live yet, next is the first slide of the selected item
		if (!this.liveItemId && this.selectedItem) {
			return this.selectedSlides[0] ?? null;
		}
		return null;
	}

	private async loadThemes() {
		const api = tryElectron();
		if (!api) {
			this.themes = [];
			return;
		}
		try {
			this.themes = await api.db.themes.list();
		} catch {
			this.themes = [];
		}
	}

	async refreshThemes() {
		await this.loadThemes();
		this.slidesCache.clear();
		this.themesVersion++;
	}

	private getItemSlides(item: ServiceItem): Slide[] {
		void this.themesVersion;
		if (!this.slidesCache.has(item.id)) {
			this.slidesCache.set(item.id, generateItemSlides(item, this.themes));
		}
		return this.slidesCache.get(item.id)!;
	}

	private persistSession() {
		if (!this.currentService) return;
		const data: SavedSession = {
			serviceId: this.currentService.id,
			selectedItemId: this.selectedItemId,
			selectedSlideIndex: this.selectedSlideIndex,
			liveItemId: this.rehearsing ? (this.realCursor?.itemId ?? null) : this.liveItemId,
			liveSlideIndex: this.rehearsing ? (this.realCursor?.index ?? 0) : this.liveSlideIndex,
			savedAt: Date.now()
		};
		try {
			globalThis.localStorage?.setItem(SESSION_KEY, JSON.stringify(data));
		} catch {
			// The runner can continue when session storage is unavailable.
		}
	}

	restoreLastSession(): Promise<boolean> {
		if (this.restorePromise) return this.restorePromise;
		this.restorePromise = this.restoreSession().finally(() => {
			this.restorePromise = null;
		});
		return this.restorePromise;
	}

	private async restoreSession() {
		if (this.currentService) return false;
		const api = tryElectron();
		if (!api) return false;
		try {
			const raw = globalThis.localStorage?.getItem(SESSION_KEY);
			if (!raw) return false;
			const saved = JSON.parse(raw) as SavedSession;
			if (!saved.serviceId) return false;
			const revision = this.serviceRevision;
			const service = await api.db.services.get(saved.serviceId);
			if (!service || revision !== this.serviceRevision) return false;
			await this.loadService(service);
			if (revision + 1 !== this.serviceRevision) return false;
			this.selectedItemId = this.items.some((item) => item.id === saved.selectedItemId)
				? saved.selectedItemId
				: (this.items[0]?.id ?? null);
			this.selectedSlideIndex = Math.max(0, saved.selectedSlideIndex ?? 0);
			this.liveItemId = this.items.some((item) => item.id === saved.liveItemId)
				? saved.liveItemId
				: null;
			this.liveSlideIndex = Math.max(0, saved.liveSlideIndex ?? 0);
			this.persistSession();
			return true;
		} catch {
			return false;
		}
	}

	async loadService(service: Service) {
		const revision = ++this.serviceRevision;
		this.publishEpoch++;
		await this.loadThemes();
		if (revision !== this.serviceRevision) return;
		this.currentService = service;
		this.items = [...service.items].sort((a, b) => a.sequence_order - b.sequence_order);
		this.slidesCache.clear();
		this.selectedItemId = this.items[0]?.id ?? null;
		this.selectedSlideIndex = 0;
		this.liveItemId = null;
		this.liveSlideIndex = 0;
		this.rehearsing = false;
		this.realCursor = null;
		this.persistSession();
	}

	async refreshCurrentService() {
		if (!this.currentService) return;
		const api = tryElectron();
		if (!api) return;
		const service = await api.db.services.get(this.currentService.id);
		if (!service) return;
		await this.loadThemes();

		const selectedItemId = this.selectedItemId;
		const selectedSlideIndex = this.selectedSlideIndex;
		const liveItemId = this.liveItemId;
		const liveSlideIndex = this.liveSlideIndex;

		this.currentService = service;
		this.items = [...service.items].sort((a, b) => a.sequence_order - b.sequence_order);
		this.slidesCache.clear();
		this.selectedItemId = this.items.some((item) => item.id === selectedItemId)
			? selectedItemId
			: (this.items[0]?.id ?? null);
		this.selectedSlideIndex = Math.max(0, selectedSlideIndex);
		this.liveItemId = this.items.some((item) => item.id === liveItemId) ? liveItemId : null;
		this.liveSlideIndex = Math.max(0, liveSlideIndex);
		if (
			this.realCursor?.itemId &&
			!this.items.some((item) => item.id === this.realCursor?.itemId)
		) {
			this.realCursor = { itemId: null, index: 0 };
		}
		this.persistSession();
	}

	republishLiveMedia(mediaId: string) {
		const epoch = this.publishEpoch;
		const serviceRevision = this.serviceRevision;
		return this.runLiveAction(async () => {
			if (epoch !== this.publishEpoch || serviceRevision !== this.serviceRevision) return;
			const liveItem = this.liveItem;
			if (!liveItem) return;
			const data = parseCustomData(liveItem.custom_data);
			if (data?.mediaId !== mediaId) return;
			const slide = this.currentLiveSlide;
			if (!slide) return;
			if (this.rehearsing) return;
			if (outputStore.state.mode !== 'live' && outputStore.state.mode !== 'freeze') return;
			if (epoch !== this.publishEpoch || serviceRevision !== this.serviceRevision) return;
			await outputStore.goLive(slide);
		});
	}

	selectItem(itemId: string) {
		// Selection NEVER sends content live
		this.selectedItemId = itemId;
		this.selectedSlideIndex = 0;
		this.persistSession();
	}

	selectSlide(index: number) {
		this.selectedSlideIndex = index;
		this.persistSession();
	}

	private selectLiveSlide() {
		if (!this.liveItemId) return;
		this.selectedItemId = this.liveItemId;
		this.selectedSlideIndex = this.liveSlideIndex;
	}

	clearLiveSelection() {
		this.liveItemId = null;
		this.liveSlideIndex = 0;
		this.persistSession();
	}

	private runLiveAction(action: () => Promise<void>): Promise<void> {
		const pending = this.liveAction.then(action);
		this.liveAction = pending.catch(() => {});
		return pending;
	}

	private async publishSlide(
		itemId: string,
		index: number,
		select = false,
		epoch = this.publishEpoch,
		serviceRevision = this.serviceRevision
	): Promise<boolean> {
		if (epoch !== this.publishEpoch || serviceRevision !== this.serviceRevision) return false;
		const item = this.items.find((entry) => entry.id === itemId);
		if (!item) return false;
		const slides = this.getItemSlides(item);
		const slideIndex = Math.min(Math.max(0, index), slides.length - 1);
		const slide = slides[slideIndex];
		if (!slide) return false;

		if (!this.rehearsing) await outputStore.goLive(slide);
		if (
			serviceRevision === this.serviceRevision &&
			this.items.some((entry) => entry.id === itemId)
		) {
			this.liveItemId = itemId;
			this.liveSlideIndex = slideIndex;
			if (select) this.selectLiveSlide();
			this.persistSession();
		}
		return true;
	}

	goLive() {
		const itemId = this.selectedItemId;
		const index = this.selectedSlideIndex;
		const epoch = this.publishEpoch;
		const serviceRevision = this.serviceRevision;
		return this.runLiveAction(async () => {
			if (epoch !== this.publishEpoch || serviceRevision !== this.serviceRevision) return;
			if (itemId) await this.publishSlide(itemId, index, false, epoch, serviceRevision);
		});
	}

	next() {
		const epoch = this.publishEpoch;
		const serviceRevision = this.serviceRevision;
		return this.runLiveAction(async () => {
			if (epoch !== this.publishEpoch || serviceRevision !== this.serviceRevision) return;
			if (!this.liveItemId) {
				if (this.selectedItemId) {
					await this.publishSlide(this.selectedItemId, 0, false, epoch, serviceRevision);
				}
				return;
			}
			const index = this.liveSlideIndex + 1;
			if (index < this.liveSlides.length) {
				await this.publishSlide(this.liveItemId, index, true, epoch, serviceRevision);
				return;
			}
			const liveItemIndex = this.items.findIndex((item) => item.id === this.liveItemId);
			for (const nextItem of this.items.slice(liveItemIndex + 1)) {
				if (await this.publishSlide(nextItem.id, 0, true, epoch, serviceRevision)) return;
			}
		});
	}

	previous() {
		const epoch = this.publishEpoch;
		const serviceRevision = this.serviceRevision;
		return this.runLiveAction(async () => {
			if (epoch !== this.publishEpoch || serviceRevision !== this.serviceRevision) return;
			if (!this.liveItemId) return;
			if (this.liveSlideIndex > 0) {
				await this.publishSlide(
					this.liveItemId,
					this.liveSlideIndex - 1,
					true,
					epoch,
					serviceRevision
				);
				return;
			}
			const liveItemIndex = this.items.findIndex((item) => item.id === this.liveItemId);
			for (let index = liveItemIndex - 1; index >= 0; index--) {
				const item = this.items[index];
				const lastSlide = this.getItemSlides(item).length - 1;
				if (await this.publishSlide(item.id, lastSlide, true, epoch, serviceRevision)) return;
			}
		});
	}

	clearLive() {
		this.publishEpoch++;
		return this.runLiveAction(async () => {
			if (!this.rehearsing) await outputStore.clearLive();
			this.clearLiveSelection();
		});
	}

	/** Start or end rehearsal. Ending restores the real live cursor and sends nothing. */
	setRehearsal(on: boolean) {
		this.publishEpoch++;
		return this.runLiveAction(async () => {
			if (on === this.rehearsing) return;
			if (on) {
				this.realCursor = { itemId: this.liveItemId, index: this.liveSlideIndex };
				this.rehearsing = true;
				this.liveItemId = null;
				this.liveSlideIndex = 0;
			} else {
				const real = this.realCursor;
				this.rehearsing = false;
				this.realCursor = null;
				this.liveItemId = real && this.items.some((i) => i.id === real.itemId) ? real.itemId : null;
				this.liveSlideIndex = real?.index ?? 0;
			}
			this.persistSession();
		});
	}

	setOutputMode(mode: OutputMode) {
		if (mode !== 'live') this.publishEpoch++;
		return this.runLiveAction(async () => {
			await outputStore.setMode(mode);
		});
	}

	closeOutputWindow() {
		this.publishEpoch++;
		return this.runLiveAction(async () => {
			await outputStore.closeWindow();
		});
	}

	async addItem(item: Partial<ServiceItem>, linkedSong?: Song): Promise<ServiceItem | null> {
		if (!this.currentService) return null;
		const api = tryElectron();
		if (!api) return null;

		const created = await api.db.serviceItems.add(this.currentService.id, item);
		if (linkedSong && created.library_song_id === linkedSong.id) {
			created.song = linkedSong;
		}
		const reordered = this.items.map((entry, index) => ({
			...entry,
			sequence_order: index >= created.sequence_order ? index + 1 : index
		}));
		this.items = [...reordered, created].sort((a, b) => a.sequence_order - b.sequence_order);
		this.selectedItemId = created.id;
		this.selectedSlideIndex = 0;
		this.slidesCache.clear();
		this.persistSession();
		return created;
	}

	async addSongToService(song: Song, sequenceOrder?: number) {
		await this.addItem(
			{
				item_type: 'song',
				sequence_order: sequenceOrder,
				library_song_id: song.id,
				snapshot_title: song.title,
				snapshot_data: JSON.stringify({ title: song.title, sections: song.sections }),
				theme_id: song.preferred_theme_id
			},
			song
		);
	}

	async addBibleToService(result: BibleSearchResult) {
		await this.addItem({
			item_type: 'bible',
			snapshot_title: result.reference,
			custom_data: JSON.stringify({
				bibleId: result.bible.id,
				reference: result.reference,
				translation: result.bible.abbreviation,
				slides: result.slides
			})
		});
	}

	async addMediaToService(media: MediaItem, sequenceOrder?: number) {
		await this.addItem({
			item_type: media.media_type,
			sequence_order: sequenceOrder,
			snapshot_title: media.name,
			custom_data: JSON.stringify({
				filePath: media.file_path,
				mediaId: media.id,
				subtitlePath: media.subtitle_path,
				subtitleSourcePath: media.subtitle_source_path,
				subtitleOffsetMs: media.subtitle_offset_ms,
				subtitlePosition: media.subtitle_position,
				videoFit: media.video_fit
			})
		});
	}

	async addSlideGroupToService(group: SlideGroup, sequenceOrder?: number) {
		const slides = slidesFromSlideGroup(group);
		await this.addItem({
			item_type: 'slide_group',
			sequence_order: sequenceOrder,
			snapshot_title: group.name,
			custom_data: JSON.stringify({ slideGroupId: group.id, slides })
		});
	}

	async addSlideToService(group: SlideGroup, slideIndex: number, sequenceOrder?: number) {
		const slide = group.slides[slideIndex];
		if (!slide) throw new Error('Select a slide to add to the service.');
		await this.addSlideGroupToService(
			{
				...group,
				name: slide.title?.trim() || `${group.name} — Slide ${slideIndex + 1}`,
				slides: [slide]
			},
			sequenceOrder
		);
	}

	separateSlides(itemId: string) {
		return this.runLiveAction(async () => {
			const api = tryElectron();
			if (!api || !this.currentService) return;
			if (this.isItemLive(itemId))
				throw new Error('Move live output to another item before separating these slides.');
			const ids = await api.db.serviceItems.separateSlides(itemId);
			await this.refreshCurrentService();
			this.selectedItemId = ids[0] ?? null;
			this.selectedSlideIndex = 0;
			this.persistSession();
		});
	}

	removeItem(itemId: string) {
		const removingPausedRealLive = this.rehearsing && this.realCursor?.itemId === itemId;
		if (this.liveItemId === itemId || removingPausedRealLive) this.publishEpoch++;
		return this.runLiveAction(async () => {
			const api = tryElectron();
			if (!api) return;
			if (removingPausedRealLive) {
				await outputStore.clearLive();
				this.realCursor = { itemId: null, index: 0 };
			}
			if (this.liveItemId === itemId) {
				if (!this.rehearsing) await outputStore.clearLive();
				if (this.liveItemId === itemId) this.clearLiveSelection();
			}
			await api.db.serviceItems.delete(itemId);
			this.items = this.items.filter((i) => i.id !== itemId);
			this.slidesCache.delete(itemId);
			if (this.selectedItemId === itemId) {
				this.selectedItemId = this.items[0]?.id ?? null;
				this.selectedSlideIndex = 0;
			}
			this.persistSession();
		});
	}

	async duplicateItem(itemId: string): Promise<ServiceItem | null> {
		if (!this.currentService) return null;
		const api = tryElectron();
		if (!api) return null;
		const source = this.items.find((item) => item.id === itemId);
		if (!source) return null;

		const duplicate = await api.db.serviceItems.add(this.currentService.id, {
			item_type: source.item_type,
			library_song_id: source.library_song_id,
			snapshot_title: `${source.snapshot_title ?? source.song?.title ?? 'Untitled'} (copy)`,
			snapshot_data: source.snapshot_data,
			custom_data: source.custom_data,
			theme_id: source.theme_id
		});
		duplicate.song = source.song ?? null;

		const sourceIndex = this.items.findIndex((item) => item.id === itemId);
		const reordered = [...this.items];
		reordered.splice(sourceIndex + 1, 0, duplicate);
		await api.db.serviceItems.reorder(
			this.currentService.id,
			reordered.map((item) => item.id)
		);
		this.items = reordered.map((item, index) => ({ ...item, sequence_order: index }));
		this.selectedItemId = duplicate.id;
		this.selectedSlideIndex = 0;
		this.slidesCache.clear();
		this.persistSession();
		return duplicate;
	}

	/** Save a per-service section order for a song. `null` restores the natural order. */
	async setSongArrangement(itemId: string, arrangement: number[] | null) {
		const api = tryElectron();
		const item = this.items.find((entry) => entry.id === itemId);
		if (!api || !item || item.item_type !== 'song') throw new Error('Select a song to arrange.');
		if (this.isItemLive(itemId))
			throw new Error('Take the song off live before changing its order.');
		const data = { ...(parseCustomData(item.custom_data) ?? {}) };
		if (arrangement && arrangement.length > 0) data.arrangement = arrangement;
		else delete data.arrangement;
		const updated = await api.db.serviceItems.update(itemId, {
			custom_data: Object.keys(data).length > 0 ? JSON.stringify(data) : null
		});
		this.items = this.items.map((entry) =>
			entry.id === itemId ? { ...entry, ...updated, song: entry.song } : entry
		);
		if (this.currentService)
			this.currentService = { ...this.currentService, items: [...this.items] };
		this.slidesCache.delete(itemId);
		this.selectedSlideIndex = 0;
		this.persistSession();
	}

	async updateItemTitle(itemId: string, title: string): Promise<ServiceItem | null> {
		const api = tryElectron();
		if (!api) return null;
		const cleanTitle = title.trim();
		if (!cleanTitle) return null;
		const updated = await api.db.serviceItems.update(itemId, { snapshot_title: cleanTitle });
		this.items = this.items.map((item) =>
			item.id === itemId ? { ...item, snapshot_title: updated.snapshot_title } : item
		);
		this.slidesCache.delete(itemId);
		this.persistSession();
		return updated;
	}

	async updateItemSlide(
		itemId: string,
		slideIndex: number,
		slide: Slide,
		applyAppearanceToItem = false
	) {
		const api = tryElectron();
		const item = this.items.find((entry) => entry.id === itemId);
		if (!api || !this.currentService || !item)
			throw new Error('Open the service before editing its slides.');
		if (item.item_type !== 'bible' && item.item_type !== 'slide_group')
			throw new Error('Select a Scripture or custom slide to edit.');
		const data = parseCustomData(item.custom_data);
		if (
			!data ||
			!Array.isArray(data.slides) ||
			!Number.isInteger(slideIndex) ||
			slideIndex < 0 ||
			slideIndex >= data.slides.length
		)
			throw new Error('That slide is no longer available. Reopen the service and try again.');
		const slides = (data.slides as Slide[]).map((entry, index) => {
			if (index === slideIndex) return cloneSlideForIpc(slide);
			return applyAppearanceToItem
				? { ...entry, theme: slide.theme ? { ...slide.theme } : slide.theme }
				: entry;
		});
		const updated = await api.db.serviceItems.update(itemId, {
			custom_data: JSON.stringify({ ...data, slides })
		});
		this.items = this.items.map((entry) =>
			entry.id === itemId ? { ...entry, ...updated, song: entry.song } : entry
		);
		this.currentService = { ...this.currentService, items: [...this.items] };
		this.slidesCache.delete(itemId);
		this.persistSession();
	}

	async reorderItems(itemIds: string[]) {
		const api = tryElectron();
		if (!api || !this.currentService) return;

		await api.db.serviceItems.reorder(this.currentService.id, itemIds);
		// Re-sort items locally
		const reordered = itemIds
			.map((id, idx) => {
				const item = this.items.find((i) => i.id === id);
				return item ? { ...item, sequence_order: idx } : null;
			})
			.filter((x): x is ServiceItem => x !== null);
		this.items = reordered;
		this.persistSession();
	}

	async moveItem(itemId: string, direction: 'up' | 'down') {
		const idx = this.items.findIndex((i) => i.id === itemId);
		if (idx < 0) return;
		const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
		if (targetIdx < 0 || targetIdx >= this.items.length) return;

		const newItems = [...this.items];
		[newItems[idx], newItems[targetIdx]] = [newItems[targetIdx], newItems[idx]];
		await this.reorderItems(newItems.map((i) => i.id));
	}

	async savePresenterNotes(markdown: string, durationMinutes: number) {
		const api = tryElectron();
		const serviceId = this.currentService?.id;
		if (!api || !serviceId)
			throw new Error('Open a service in the desktop app before saving notes.');
		const saved = await api.db.services.update(serviceId, {
			presenter_notes: markdown,
			presenter_duration_minutes: durationMinutes
		});
		if (this.currentService?.id === serviceId) {
			this.currentService = {
				...this.currentService,
				presenter_notes: saved.presenter_notes,
				presenter_duration_minutes: saved.presenter_duration_minutes
			};
		}
	}

	async saveService() {
		const api = tryElectron();
		if (!api || !this.currentService) return;
		await api.db.services.update(this.currentService.id, {
			name: this.currentService.name,
			date: this.currentService.date
		});
	}

	clear() {
		this.serviceRevision++;
		this.publishEpoch++;
		this.currentService = null;
		this.items = [];
		this.selectedItemId = null;
		this.selectedSlideIndex = 0;
		this.liveItemId = null;
		this.liveSlideIndex = 0;
		this.rehearsing = false;
		this.realCursor = null;
		this.slidesCache.clear();
		try {
			globalThis.localStorage?.removeItem(SESSION_KEY);
		} catch {
			// The local session is already cleared in memory.
		}
	}
}

export const serviceStore = new ServiceStore();
