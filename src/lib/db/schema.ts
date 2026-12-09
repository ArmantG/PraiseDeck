import { randomUUID } from 'node:crypto';
import { integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

const genId = () => randomUUID();
const now = () => Date.now();

// ── Themes ───────────────────────────────────────────────────────────
// Projection appearance presets for different content types.

export const themes = sqliteTable('themes', {
	id: text('id').primaryKey().$defaultFn(genId),
	name: text('name').notNull(),
	type: text('type', { enum: ['lyrics', 'bible', 'sermon', 'default'] })
		.notNull()
		.default('default'),
	background_color: text('background_color').default('#151217'),
	background_image_path: text('background_image_path'),
	background_fit: text('background_fit', { enum: ['cover', 'contain'] }),
	background_position: text('background_position', {
		enum: ['center', 'top', 'bottom', 'left', 'right']
	}),
	background_overlay_opacity: integer('background_overlay_opacity'),
	text_color: text('text_color').default('#faf7f2'),
	font_family: text('font_family').default('Inter, Segoe UI, system-ui, sans-serif'),
	font_size: text('font_size').default('2.75rem'),
	text_align: text('text_align', { enum: ['left', 'center', 'right'] }).default('center'),
	padding: text('padding').default('72px 88px'),
	is_default: integer('is_default').notNull().default(0),
	created_at: integer('created_at').notNull().$defaultFn(now)
});

// ── Songs ────────────────────────────────────────────────────────────
// Reusable master song library. Stored once, referenced by services.

export const songs = sqliteTable('songs', {
	id: text('id').primaryKey().$defaultFn(genId),
	title: text('title').notNull(),
	alternate_title: text('alternate_title'),
	author: text('author'),
	copyright: text('copyright'),
	ccli_number: text('ccli_number'),
	key: text('key'),
	tempo: text('tempo'),
	notes: text('notes'),
	preferred_theme_id: text('preferred_theme_id').references(() => themes.id),
	raw_lyrics: text('raw_lyrics').notNull().default(''),
	created_at: integer('created_at').notNull().$defaultFn(now),
	updated_at: integer('updated_at').notNull().$defaultFn(now),
	last_used_at: integer('last_used_at')
});

export const song_sections = sqliteTable('song_sections', {
	id: text('id').primaryKey().$defaultFn(genId),
	song_id: text('song_id')
		.notNull()
		.references(() => songs.id, { onDelete: 'cascade' }),
	section_type: text('section_type', {
		enum: ['verse', 'chorus', 'bridge', 'tag', 'ending', 'custom']
	}).notNull(),
	section_label: text('section_label'),
	sequence_order: integer('sequence_order').notNull(),
	lyrics: text('lyrics').notNull()
});

// ── Services ─────────────────────────────────────────────────────────
// Saved show/session documents for one gathering.

export const services = sqliteTable('services', {
	id: text('id').primaryKey().$defaultFn(genId),
	name: text('name').notNull(),
	date: text('date'),
	presenter_notes: text('presenter_notes').notNull().default(''),
	presenter_duration_minutes: integer('presenter_duration_minutes').notNull().default(30),
	is_template: integer('is_template').notNull().default(0),
	is_archived: integer('is_archived').notNull().default(0),
	created_at: integer('created_at').notNull().$defaultFn(now),
	updated_at: integer('updated_at').notNull().$defaultFn(now)
});

export const service_items = sqliteTable('service_items', {
	id: text('id').primaryKey().$defaultFn(genId),
	service_id: text('service_id')
		.notNull()
		.references(() => services.id, { onDelete: 'cascade' }),
	sequence_order: integer('sequence_order').notNull(),
	item_type: text('item_type', {
		enum: ['song', 'bible', 'slide_group', 'image', 'video', 'audio']
	}).notNull(),
	library_song_id: text('library_song_id').references(() => songs.id),
	snapshot_title: text('snapshot_title'),
	snapshot_data: text('snapshot_data'),
	custom_data: text('custom_data'),
	theme_id: text('theme_id').references(() => themes.id),
	created_at: integer('created_at').notNull().$defaultFn(now)
});

export const service_item_overrides = sqliteTable('service_item_overrides', {
	id: text('id').primaryKey().$defaultFn(genId),
	service_item_id: text('service_item_id')
		.notNull()
		.references(() => service_items.id, {
			onDelete: 'cascade'
		}),
	override_type: text('override_type').notNull(),
	override_value: text('override_value').notNull()
});

// ── Media ────────────────────────────────────────────────────────────
// Linked local media files (video, audio, image).

export const media_items = sqliteTable('media_items', {
	id: text('id').primaryKey().$defaultFn(genId),
	name: text('name').notNull(),
	file_path: text('file_path').notNull(),
	media_type: text('media_type', {
		enum: ['video', 'audio', 'image']
	}).notNull(),
	subtitle_path: text('subtitle_path'),
	subtitle_source_path: text('subtitle_source_path'),
	subtitle_offset_ms: integer('subtitle_offset_ms').notNull().default(0),
	subtitle_position: text('subtitle_position', {
		enum: ['top', 'middle', 'bottom']
	})
		.notNull()
		.default('bottom'),
	video_fit: text('video_fit', { enum: ['contain', 'cover', 'stretch'] })
		.notNull()
		.default('contain'),
	mime_type: text('mime_type'),
	width: integer('width'),
	height: integer('height'),
	duration: real('duration'),
	file_size: integer('file_size'),
	file_hash: text('file_hash'),
	last_verified_at: integer('last_verified_at'),
	created_at: integer('created_at').notNull().$defaultFn(now)
});

// ── Slide Groups ─────────────────────────────────────────────────────
// Custom presentation slides (sermon notes, announcements, etc.).

export const slide_groups = sqliteTable('slide_groups', {
	id: text('id').primaryKey().$defaultFn(genId),
	name: text('name').notNull(),
	created_at: integer('created_at').notNull().$defaultFn(now),
	updated_at: integer('updated_at').notNull().$defaultFn(now)
});

export const slides = sqliteTable('slides', {
	id: text('id').primaryKey().$defaultFn(genId),
	group_id: text('group_id')
		.notNull()
		.references(() => slide_groups.id, { onDelete: 'cascade' }),
	sequence_order: integer('sequence_order').notNull(),
	layout: text('layout', {
		enum: ['title', 'body', 'scripture', 'image']
	}).notNull(),
	title: text('title'),
	body: text('body'),
	background_color: text('background_color'),
	background_image_path: text('background_image_path'),
	background_fit: text('background_fit', { enum: ['cover', 'contain'] }).default('cover'),
	background_position: text('background_position', {
		enum: ['center', 'top', 'bottom', 'left', 'right']
	}).default('center'),
	background_overlay_opacity: integer('background_overlay_opacity').default(42),
	text_color: text('text_color'),
	font_family: text('font_family'),
	font_size: text('font_size'),
	text_align: text('text_align', { enum: ['left', 'center', 'right'] }),
	padding: text('padding'),
	theme_id: text('theme_id').references(() => themes.id)
});

// ── Bible ────────────────────────────────────────────────────────────
// Imported Bible translations (schema ready for Phase 2).

export const bibles = sqliteTable('bibles', {
	id: text('id').primaryKey().$defaultFn(genId),
	name: text('name').notNull(),
	abbreviation: text('abbreviation').notNull(),
	language: text('language'),
	source_format: text('source_format', {
		enum: ['zefania', 'osis', 'simple', 'usfx', 'usx', 'opensong']
	}),
	license_note: text('license_note'),
	imported_at: integer('imported_at').notNull().$defaultFn(now)
});

export const bible_books = sqliteTable('bible_books', {
	id: text('id').primaryKey().$defaultFn(genId),
	bible_id: text('bible_id')
		.notNull()
		.references(() => bibles.id, { onDelete: 'cascade' }),
	canonical_order: integer('canonical_order').notNull(),
	code: text('code'),
	name: text('name').notNull(),
	short_name: text('short_name')
});

export const bible_verses = sqliteTable('bible_verses', {
	id: text('id').primaryKey().$defaultFn(genId),
	bible_id: text('bible_id')
		.notNull()
		.references(() => bibles.id, { onDelete: 'cascade' }),
	book_id: text('book_id')
		.notNull()
		.references(() => bible_books.id, { onDelete: 'cascade' }),
	chapter: integer('chapter').notNull(),
	verse: integer('verse').notNull(),
	text: text('text').notNull(),
	heading: text('heading'),
	paragraph_marker: integer('paragraph_marker').default(0)
});

// ── Output Settings ──────────────────────────────────────────────────
// Persisted preferences for display routing and output configuration.

export const output_settings = sqliteTable('output_settings', {
	id: text('id').primaryKey().$defaultFn(genId),
	key: text('key').notNull().unique(),
	value: text('value').notNull()
});

export const output_display_preferences = sqliteTable('output_display_preferences', {
	id: text('id').primaryKey().$defaultFn(genId),
	display_label: text('display_label'),
	display_id: integer('display_id'),
	bounds_x: integer('bounds_x'),
	bounds_y: integer('bounds_y'),
	bounds_width: integer('bounds_width'),
	bounds_height: integer('bounds_height'),
	is_fullscreen: integer('is_fullscreen').notNull().default(1),
	updated_at: integer('updated_at').notNull().$defaultFn(now)
});
