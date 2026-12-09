import path from 'node:path';
import type {
	ItemType,
	MediaType,
	OutputMode,
	OutputState,
	SectionType,
	ServiceInput,
	ServiceItem,
	ServiceBundle,
	Slide,
	SongInput,
	SubtitlePosition,
	Theme,
	VideoFit
} from '../../../src/lib/types';

const SECTION_TYPES: readonly SectionType[] = [
	'verse',
	'chorus',
	'bridge',
	'tag',
	'ending',
	'custom'
];
const ITEM_TYPES: readonly ItemType[] = ['song', 'bible', 'slide_group', 'image', 'video', 'audio'];
const MEDIA_TYPES: readonly MediaType[] = ['video', 'audio', 'image'];
const OUTPUT_MODES: readonly OutputMode[] = [
	'live',
	'hidden',
	'blank',
	'logo',
	'freeze',
	'test-pattern'
];
const SUBTITLE_POSITIONS: readonly SubtitlePosition[] = ['top', 'middle', 'bottom'];
const VIDEO_FITS: readonly VideoFit[] = ['contain', 'cover', 'stretch'];
const THEME_TYPES: readonly Theme['type'][] = ['lyrics', 'bible', 'sermon', 'default'];
const TEXT_ALIGNS: readonly NonNullable<Theme['text_align']>[] = ['left', 'center', 'right'];
const BACKGROUND_FITS = ['cover', 'contain'] as const;
const BACKGROUND_POSITIONS = ['center', 'top', 'bottom', 'left', 'right'] as const;
const MEDIA_CONTROL_ACTIONS = ['play', 'pause', 'stop', 'seek'] as const;

type MediaControlAction = (typeof MEDIA_CONTROL_ACTIONS)[number];

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function stringValue(value: unknown, name: string, maxLength: number, allowEmpty = true): string {
	if (typeof value !== 'string') throw new Error(`${name} must be text.`);
	const normalized = value.replace(/\0/g, '').trim();
	if (!allowEmpty && normalized.length === 0) throw new Error(`${name} is required.`);
	if (normalized.length > maxLength) throw new Error(`${name} is too long.`);
	return normalized;
}

export function optionalString(
	value: unknown,
	name: string,
	maxLength = 1000
): string | null | undefined {
	if (value === undefined) return undefined;
	if (value === null) return null;
	return stringValue(value, name, maxLength);
}

export function requiredString(value: unknown, name: string, maxLength = 1000): string {
	return stringValue(value, name, maxLength, false);
}

export function requiredId(value: unknown, name = 'id'): string {
	return requiredString(value, name, 128);
}

export function optionalInteger(value: unknown, name: string): number | undefined {
	if (value === undefined) return undefined;
	if (typeof value !== 'number' || !Number.isInteger(value))
		throw new Error(`${name} must be an integer.`);
	return value;
}

export function requiredInteger(value: unknown, name: string): number {
	if (typeof value !== 'number' || !Number.isInteger(value))
		throw new Error(`${name} must be an integer.`);
	return value;
}

function optionalBoundedInteger(
	value: unknown,
	name: string,
	min: number,
	max: number
): number | null {
	if (value === undefined || value === null) return null;
	const integer = requiredInteger(value, name);
	if (integer < min || integer > max) throw new Error(`${name} is out of range.`);
	return integer;
}

export function requiredBoolean(value: unknown, name: string): boolean {
	if (typeof value !== 'boolean') throw new Error(`${name} must be true or false.`);
	return value;
}

export function optionalJsonString(value: unknown, name: string, maxLength = 200_000) {
	const text = optionalString(value, name, maxLength);
	if (typeof text === 'string' && text.length > 0) {
		JSON.parse(text);
	}
	return text;
}

export function requiredFilePath(value: unknown, name = 'file path'): string {
	const filePath = requiredString(value, name, 4096);
	if (!path.isAbsolute(filePath)) throw new Error(`${name} must be an absolute path.`);
	return filePath;
}

function enumValue<T extends string>(
	value: unknown,
	allowed: readonly T[],
	name: string,
	fallback?: T
): T {
	if (value === undefined && fallback !== undefined) return fallback;
	if (typeof value !== 'string' || !allowed.includes(value as T)) {
		throw new Error(`${name} is not supported.`);
	}
	return value as T;
}

function optionalEnum<T extends string>(
	value: unknown,
	allowed: readonly T[],
	name: string
): T | undefined {
	if (value === undefined) return undefined;
	return enumValue(value, allowed, name);
}

export function validatedSongInput(value: unknown): SongInput {
	if (!isPlainObject(value)) throw new Error('Song data is invalid.');
	const sectionsValue = value.sections;
	if (!Array.isArray(sectionsValue) || sectionsValue.length === 0 || sectionsValue.length > 200) {
		throw new Error('Song must have between 1 and 200 sections.');
	}
	return {
		title: requiredString(value.title, 'Song title', 200),
		alternate_title: optionalString(value.alternate_title, 'Alternate title', 200),
		author: optionalString(value.author, 'Author', 200),
		copyright: optionalString(value.copyright, 'Copyright', 500),
		ccli_number: optionalString(value.ccli_number, 'CCLI number', 80),
		key: optionalString(value.key, 'Key', 40),
		tempo: optionalString(value.tempo, 'Tempo', 80),
		notes: optionalString(value.notes, 'Notes', 2000),
		raw_lyrics: optionalString(value.raw_lyrics, 'Raw lyrics', 100_000) ?? '',
		sections: sectionsValue.map((section, index) => {
			if (!isPlainObject(section)) throw new Error(`Song section ${index + 1} is invalid.`);
			return {
				section_type: enumValue(section.section_type, SECTION_TYPES, 'Section type', 'verse'),
				section_label: optionalString(section.section_label, 'Section label', 80) ?? null,
				sequence_order: requiredInteger(section.sequence_order, 'Section order'),
				lyrics: requiredString(section.lyrics, 'Lyrics', 50_000)
			};
		})
	};
}

function presenterNotes(value: unknown): string | undefined {
	if (value === undefined) return undefined;
	if (typeof value !== 'string' || value.length > 200_000)
		throw new Error('Presenter notes must be text under 200,000 characters.');
	return value.replace(/\0/g, '');
}

function presenterDuration(value: unknown): number | undefined {
	if (value === undefined) return undefined;
	const duration = requiredInteger(value, 'Presentation duration');
	if (duration < 1 || duration > 240)
		throw new Error('Presentation duration must be between 1 and 240 minutes.');
	return duration;
}

export function validatedServiceInput(value: unknown): ServiceInput {
	if (!isPlainObject(value)) throw new Error('Service data is invalid.');
	return {
		name: requiredString(value.name, 'Service name', 200),
		presenter_notes: presenterNotes(value.presenter_notes),
		presenter_duration_minutes: presenterDuration(value.presenter_duration_minutes),
		date: optionalString(value.date, 'Service date', 40) ?? null,
		is_template: optionalInteger(value.is_template, 'Template flag')
	};
}

export function validatedServiceUpdate(value: unknown) {
	if (!isPlainObject(value)) throw new Error('Service update is invalid.');
	return {
		name: value.name === undefined ? undefined : requiredString(value.name, 'Service name', 200),
		presenter_notes: presenterNotes(value.presenter_notes),
		presenter_duration_minutes: presenterDuration(value.presenter_duration_minutes),
		date: optionalString(value.date, 'Service date', 40),
		is_template: optionalInteger(value.is_template, 'Template flag'),
		is_archived: optionalInteger(value.is_archived, 'Archive flag')
	};
}

export function validatedServiceItemInput(value: unknown): Partial<ServiceItem> {
	if (!isPlainObject(value)) throw new Error('Service item data is invalid.');
	return {
		sequence_order: optionalInteger(value.sequence_order, 'Item order'),
		item_type: enumValue(value.item_type, ITEM_TYPES, 'Item type', 'song'),
		library_song_id: optionalString(value.library_song_id, 'Song id', 128) ?? null,
		snapshot_title: optionalString(value.snapshot_title, 'Item title', 300) ?? null,
		snapshot_data: optionalJsonString(value.snapshot_data, 'Snapshot data') ?? null,
		custom_data: optionalJsonString(value.custom_data, 'Custom data') ?? null,
		theme_id: optionalString(value.theme_id, 'Theme id', 128) ?? null
	};
}

export function validatedServiceItemUpdate(value: unknown): Partial<ServiceItem> {
	if (!isPlainObject(value)) throw new Error('Service item update is invalid.');
	return {
		item_type: optionalEnum(value.item_type, ITEM_TYPES, 'Item type'),
		snapshot_title: optionalString(value.snapshot_title, 'Item title', 300),
		snapshot_data: optionalJsonString(value.snapshot_data, 'Snapshot data'),
		custom_data: optionalJsonString(value.custom_data, 'Custom data'),
		theme_id: optionalString(value.theme_id, 'Theme id', 128)
	};
}

export function validatedIdList(value: unknown, name = 'ids'): string[] {
	if (!Array.isArray(value) || value.length > 1000)
		throw new Error(`${name} must be a valid list.`);
	return value.map((id, index) => requiredId(id, `${name}[${index}]`));
}

export function validatedMediaType(value: unknown): MediaType {
	return enumValue(value, MEDIA_TYPES, 'Media type', 'image');
}

export function validatedSubtitleSettings(value: unknown) {
	if (!isPlainObject(value)) throw new Error('Subtitle settings are invalid.');
	return {
		subtitlePath: optionalString(value.subtitlePath, 'Subtitle path', 4096),
		subtitleSourcePath: optionalString(value.subtitleSourcePath, 'Subtitle source path', 4096),
		subtitleOffsetMs: optionalInteger(value.subtitleOffsetMs, 'Subtitle offset'),
		subtitlePosition: optionalEnum(value.subtitlePosition, SUBTITLE_POSITIONS, 'Subtitle position')
	};
}

export function validatedVideoFit(value: unknown): VideoFit {
	return enumValue(value, VIDEO_FITS, 'Video fit', 'contain');
}

export function validatedOutputMode(value: unknown): OutputMode {
	return enumValue(value, OUTPUT_MODES, 'Output mode');
}

export function validatedMediaControlAction(value: unknown): MediaControlAction {
	return enumValue(value, MEDIA_CONTROL_ACTIONS, 'Media control action');
}

export function validatedMediaPlayback(value: unknown): OutputState['mediaPlayback'] {
	if (value === null) return null;
	if (!isPlainObject(value)) throw new Error('Media playback state is invalid.');
	return {
		playing: requiredBoolean(value.playing, 'Playing'),
		currentTime:
			typeof value.currentTime === 'number' && Number.isFinite(value.currentTime)
				? value.currentTime
				: 0,
		duration:
			typeof value.duration === 'number' && Number.isFinite(value.duration) ? value.duration : 0,
		error: optionalString(value.error, 'Playback error', 500) ?? null
	};
}

export function validatedSlide(value: unknown): Slide {
	if (!isPlainObject(value)) throw new Error('Slide data is invalid.');
	const type = enumValue(
		value.type,
		['text', 'bible', 'image', 'video', 'audio'] as const,
		'Slide type'
	);
	const slide: Slide = {
		type,
		title: optionalString(value.title, 'Slide title', 300) ?? undefined,
		body: optionalString(value.body, 'Slide body', 50_000) ?? undefined,
		reference: optionalString(value.reference, 'Slide reference', 200) ?? undefined,
		translation: optionalString(value.translation, 'Slide translation', 80) ?? undefined,
		filePath: optionalString(value.filePath, 'Media path', 4096) ?? undefined,
		subtitlePath: optionalString(value.subtitlePath, 'Subtitle path', 4096) ?? undefined,
		subtitleSourcePath:
			optionalString(value.subtitleSourcePath, 'Subtitle source path', 4096) ?? undefined,
		subtitleOffsetMs: optionalInteger(value.subtitleOffsetMs, 'Subtitle offset'),
		subtitlePosition: optionalEnum(value.subtitlePosition, SUBTITLE_POSITIONS, 'Subtitle position'),
		videoFit: optionalEnum(value.videoFit, VIDEO_FITS, 'Video fit'),
		sectionLabel: optionalString(value.sectionLabel, 'Section label', 80) ?? undefined
	};
	if (isPlainObject(value.theme)) {
		slide.theme = validatedTheme(value.theme, { allowPartial: true }) as Theme;
	}
	return slide;
}

export function validatedSlideGroupData(value: unknown) {
	if (!isPlainObject(value)) throw new Error('Slide group data is invalid.');
	const slides = value.slides;
	if (!Array.isArray(slides) || slides.length > 500)
		throw new Error('Slide group slides are invalid.');
	return {
		name: requiredString(value.name, 'Slide group name', 200),
		slides: slides.map((slide, index) => {
			if (!isPlainObject(slide)) throw new Error(`Slide ${index + 1} is invalid.`);
			return {
				title: optionalString(slide.title, 'Slide title', 300) ?? null,
				body: optionalString(slide.body, 'Slide body', 50_000) ?? null,
				background_color: optionalString(slide.background_color, 'Background color', 80) ?? null,
				background_image_path:
					optionalString(slide.background_image_path, 'Background image path', 4096) ?? null,
				background_fit:
					optionalEnum(slide.background_fit, BACKGROUND_FITS, 'Background fit') ?? 'cover',
				background_position:
					optionalEnum(slide.background_position, BACKGROUND_POSITIONS, 'Background position') ??
					'center',
				background_overlay_opacity:
					optionalBoundedInteger(slide.background_overlay_opacity, 'Background overlay', 0, 80) ??
					42,
				text_color: optionalString(slide.text_color, 'Text color', 80) ?? null,
				font_family: optionalString(slide.font_family, 'Font family', 300) ?? null,
				font_size: optionalString(slide.font_size, 'Font size', 80) ?? null,
				text_align: optionalEnum(slide.text_align, TEXT_ALIGNS, 'Text alignment') ?? null,
				padding: optionalString(slide.padding, 'Padding', 120) ?? null
			};
		})
	};
}

export function validatedTheme(value: unknown, options: { allowPartial?: boolean } = {}) {
	if (!isPlainObject(value)) throw new Error('Theme data is invalid.');
	const theme: Partial<Theme> = {};
	if (!options.allowPartial || value.name !== undefined) {
		theme.name = options.allowPartial
			? optionalString(value.name, 'Theme name', 200) || 'Untitled Theme'
			: requiredString(value.name, 'Theme name', 200);
	}
	if (value.type !== undefined) theme.type = enumValue(value.type, THEME_TYPES, 'Theme type');
	if (value.background_color !== undefined)
		theme.background_color = optionalString(value.background_color, 'Background color', 80) ?? null;
	if (value.background_image_path !== undefined)
		theme.background_image_path =
			optionalString(value.background_image_path, 'Background image path', 4096) ?? null;
	if (value.background_fit !== undefined)
		theme.background_fit =
			value.background_fit === null
				? null
				: (optionalEnum(value.background_fit, BACKGROUND_FITS, 'Background fit') ?? null);
	if (value.background_position !== undefined)
		theme.background_position =
			value.background_position === null
				? null
				: (optionalEnum(value.background_position, BACKGROUND_POSITIONS, 'Background position') ??
					null);
	if (value.background_overlay_opacity !== undefined)
		theme.background_overlay_opacity = optionalBoundedInteger(
			value.background_overlay_opacity,
			'Background overlay',
			0,
			80
		);
	if (value.text_color !== undefined)
		theme.text_color = optionalString(value.text_color, 'Text color', 80) ?? null;
	if (value.font_family !== undefined)
		theme.font_family = optionalString(value.font_family, 'Font family', 300) ?? null;
	if (value.font_size !== undefined)
		theme.font_size = optionalString(value.font_size, 'Font size', 80) ?? null;
	if (value.text_align !== undefined)
		theme.text_align =
			value.text_align === null
				? null
				: (optionalEnum(value.text_align, TEXT_ALIGNS, 'Text alignment') ?? null);
	if (value.padding !== undefined)
		theme.padding = optionalString(value.padding, 'Padding', 120) ?? null;
	if (value.is_default !== undefined)
		theme.is_default = requiredInteger(value.is_default, 'Default flag');
	return theme;
}

export function validatedServiceBundle(value: unknown): ServiceBundle {
	if (!isPlainObject(value)) throw new Error('Service bundle is invalid.');
	if (value.version !== 1) throw new Error('That service bundle version is not supported.');
	if (!isPlainObject(value.service)) throw new Error('Service bundle is missing service data.');
	if (!Array.isArray(value.service.items) || value.service.items.length > 1000) {
		throw new Error('Service bundle has invalid service items.');
	}
	for (const item of value.service.items) {
		validatedServiceItemUpdate(item);
	}
	for (const [name, rows, max] of [
		['songs', value.songs, 5000],
		['media', value.media, 5000],
		['bibles', value.bibles, 100],
		['slideGroups', value.slideGroups, 1000]
	] as const) {
		if (!Array.isArray(rows) || rows.length > max) {
			throw new Error(`Service bundle has invalid ${name}.`);
		}
	}
	requiredString(value.service.name, 'Service name', 200);
	presenterNotes(value.service.presenter_notes);
	presenterDuration(value.service.presenter_duration_minutes);
	for (const song of value.songs as unknown[]) {
		if (!isPlainObject(song)) throw new Error('Service bundle has an invalid song.');
		requiredString(song.id, 'Song id', 128);
		requiredString(song.title, 'Song title', 200);
	}
	for (const media of value.media as unknown[]) {
		if (!isPlainObject(media)) throw new Error('Service bundle has invalid media.');
		requiredString(media.id, 'Media id', 128);
		requiredString(media.name, 'Media name', 300);
		// Legacy bundle imports intentionally clear paths so the operator can relink media.
		stringValue(media.file_path, 'Media path', 4096);
		enumValue(media.media_type, MEDIA_TYPES, 'Media type');
	}
	return value as unknown as ServiceBundle;
}
