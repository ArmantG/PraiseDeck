// ════════════════════════════════════════════════════════════════════
// Shared domain types — used by both SvelteKit renderer and Electron main
// ════════════════════════════════════════════════════════════════════

export type ItemType = 'song' | 'bible' | 'slide_group' | 'image' | 'video' | 'audio';
export type OutputMode = 'live' | 'hidden' | 'blank' | 'logo' | 'freeze' | 'test-pattern';
export type SectionType = 'verse' | 'chorus' | 'bridge' | 'tag' | 'ending' | 'custom';
export type SplitMode = 'auto' | 2 | 4;
export type MediaType = 'video' | 'audio' | 'image';
export type SubtitlePosition = 'top' | 'middle' | 'bottom';
export type VideoFit = 'contain' | 'cover' | 'stretch';
export type SlideLayout = 'title' | 'body' | 'scripture' | 'image';
export type SlideBackgroundFit = 'cover' | 'contain';
export type SlideBackgroundPosition = 'center' | 'top' | 'bottom' | 'left' | 'right';

// ── Songs ────────────────────────────────────────────────────────────

export interface SongSection {
	id: string;
	song_id: string;
	section_type: SectionType;
	section_label: string | null;
	sequence_order: number;
	lyrics: string;
}

export interface Song {
	id: string;
	title: string;
	alternate_title: string | null;
	author: string | null;
	copyright: string | null;
	ccli_number: string | null;
	key: string | null;
	tempo: string | null;
	notes: string | null;
	preferred_theme_id: string | null;
	raw_lyrics: string;
	sections: SongSection[];
	created_at: number;
	updated_at: number;
	last_used_at: number | null;
}

export interface SongInput {
	title: string;
	alternate_title?: string | null;
	author?: string | null;
	copyright?: string | null;
	ccli_number?: string | null;
	key?: string | null;
	tempo?: string | null;
	notes?: string | null;
	raw_lyrics?: string;
	sections: {
		section_type: SectionType;
		section_label: string | null;
		sequence_order: number;
		lyrics: string;
	}[];
}

// ── Services ─────────────────────────────────────────────────────────

export interface ServiceItem {
	id: string;
	service_id: string;
	sequence_order: number;
	item_type: ItemType;
	library_song_id: string | null;
	snapshot_title: string | null;
	snapshot_data: string | null;
	custom_data: string | null;
	theme_id: string | null;
	created_at: number;
	// Joined/recomputed fields
	song?: Song | null;
	media?: MediaItem | null;
}

export interface Service {
	id: string;
	name: string;
	date: string | null;
	presenter_notes?: string;
	presenter_duration_minutes?: number;
	is_template: number;
	is_archived: number;
	created_at: number;
	updated_at: number;
	items: ServiceItem[];
}

export interface ServiceInput {
	name: string;
	presenter_notes?: string;
	presenter_duration_minutes?: number;
	date?: string | null;
	is_template?: number;
}

// ── Media ────────────────────────────────────────────────────────────

export interface MediaItem {
	id: string;
	name: string;
	file_path: string;
	media_type: MediaType;
	subtitle_path: string | null;
	subtitle_source_path: string | null;
	subtitle_offset_ms: number;
	subtitle_position: SubtitlePosition;
	video_fit: VideoFit;
	mime_type: string | null;
	width: number | null;
	height: number | null;
	duration: number | null;
	file_size: number | null;
	file_hash: string | null;
	last_verified_at: number | null;
	created_at: number;
}

// ── Bible ───────────────────────────────────────────────────────────

export interface Bible {
	id: string;
	name: string;
	abbreviation: string;
	language: string | null;
	source_format: 'zefania' | 'osis' | 'simple' | 'usfx' | 'usx' | 'opensong' | null;
	license_note: string | null;
	imported_at: number;
}

export interface BibleVerseResult {
	book: string;
	chapter: number;
	verse: number;
	text: string;
}

export interface BibleSearchResult {
	bible: Bible;
	reference: string;
	verses: BibleVerseResult[];
	slides: Slide[];
}

export interface BibleImportResult {
	bible: Bible;
	bookCount: number;
	verseCount: number;
}

export interface BibleStats {
	bibleId: string;
	bookCount: number;
	verseCount: number;
}

// ── Slide Groups ────────────────────────────────────────────────────

export interface SlideGroupSlide {
	id: string;
	group_id: string;
	sequence_order: number;
	layout: SlideLayout;
	title: string | null;
	body: string | null;
	background_color: string | null;
	background_image_path: string | null;
	background_fit: SlideBackgroundFit | null;
	background_position: SlideBackgroundPosition | null;
	background_overlay_opacity: number | null;
	text_color: string | null;
	font_family: string | null;
	font_size: string | null;
	text_align: 'left' | 'center' | 'right' | null;
	padding: string | null;
	theme_id: string | null;
}

export type SlideGroupSlideInput = Pick<
	SlideGroupSlide,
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

export interface SlideGroup {
	id: string;
	name: string;
	created_at: number;
	updated_at: number;
	slides: SlideGroupSlide[];
}

// ── Themes ───────────────────────────────────────────────────────────

export interface Theme {
	id: string;
	name: string;
	type: 'lyrics' | 'bible' | 'sermon' | 'default';
	background_color: string | null;
	background_image_path: string | null;
	background_fit?: SlideBackgroundFit | null;
	background_position?: SlideBackgroundPosition | null;
	background_overlay_opacity?: number | null;
	text_color: string | null;
	font_family: string | null;
	font_size: string | null;
	text_align: 'left' | 'center' | 'right' | null;
	padding: string | null;
	is_default: number;
	created_at: number;
}

// ── Slides ───────────────────────────────────────────────────────────
// Generated at runtime from songs, Bible passages, or custom content.

export interface Slide {
	type: 'text' | 'bible' | 'image' | 'video' | 'audio';
	title?: string;
	body?: string;
	reference?: string;
	translation?: string;
	filePath?: string;
	subtitlePath?: string;
	subtitleSourcePath?: string;
	subtitleOffsetMs?: number;
	subtitlePosition?: SubtitlePosition;
	videoFit?: VideoFit;
	sectionLabel?: string;
	theme?: Theme | null;
}

/** What the stage display (confidence monitor) shows to singers and musicians. */
export interface StageSlideText {
	title?: string;
	body?: string;
	reference?: string;
	sectionLabel?: string;
}
export interface StagePayload {
	current: StageSlideText | null;
	next: StageSlideText | null;
	serviceName: string;
}

// ── Output State ─────────────────────────────────────────────────────
// Runtime state managed by the Electron main process.

export interface OutputState {
	mode: OutputMode;
	currentSlide: Slide | null;
	frozenSlide: Slide | null;
	liveWindowOpen: boolean;
	targetDisplayId: number | null;
	targetDisplayLabel: string | null;
	actualDisplayId: number | null;
	actualDisplayLabel: string | null;
	displayDisconnected: boolean;
	isFullscreen: boolean;
	mediaPlayback: {
		playing: boolean;
		currentTime: number;
		duration: number;
		error: string | null;
	} | null;
}

// ── Display ──────────────────────────────────────────────────────────

export interface DisplayInfo {
	id: number;
	label: string;
	isPrimary: boolean;
	isInternal: boolean;
	bounds: { x: number; y: number; width: number; height: number };
	scaleFactor: number;
}

// ── Readiness / Operations ──────────────────────────────────────────

export type PreflightStatus = 'pass' | 'warn' | 'fail';

export interface PreflightCheck {
	id: string;
	label: string;
	status: PreflightStatus;
	message: string;
	actionLabel?: string;
	actionHref?: string;
}

export interface PreflightReport {
	serviceId: string | null;
	serviceName: string | null;
	generatedAt: number;
	overallStatus: PreflightStatus;
	checks: PreflightCheck[];
	missingMedia: {
		mediaId: string | null;
		serviceItemId: string | null;
		name: string;
		filePath: string;
		source: 'library' | 'service';
	}[];
	missingBackgrounds: {
		slideGroupId: string | null;
		slideId: string | null;
		serviceItemId: string | null;
		slideIndex: number | null;
		name: string;
		filePath: string;
		source: 'library' | 'service';
	}[];
	counts: {
		services: number;
		songs: number;
		media: number;
		bibles: number;
		slideGroups: number;
	};
}

export interface DiagnosticsReport {
	appVersion: string;
	platform: NodeJS.Platform | 'browser';
	isPackaged: boolean;
	userDataPath: string;
	databasePath: string;
	logPath: string;
	outputState: OutputState;
	counts: PreflightReport['counts'];
	generatedAt: number;
}

export interface OperationResult {
	success: boolean;
	message: string;
	path?: string;
	serviceId?: string;
}

export interface ServiceBundle {
	version: 1;
	exportedAt: number;
	service: Service;
	songs: Song[];
	media: MediaItem[];
	bibles: Bible[];
	slideGroups: SlideGroup[];
}

export interface DesignAssetsBundle {
	version: 1;
	exportedAt: number;
	themes: Theme[];
	slideGroups: SlideGroup[];
}

export interface UpdateInfo {
	current: string;
	latest: string;
	url: string;
	notes: string;
}
