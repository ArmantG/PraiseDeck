import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { closeDatabase, getRawDb, initDatabase } from '../db';
import { registerDbHandlers } from './db';
import { registerOperationHandlers } from './operations';
import { insertServiceBundle } from './service-import';
import { isTrustedRendererUrl } from './senders';

type Handler = (event: unknown, ...args: unknown[]) => unknown;
const { handlers, showOpenDialog } = vi.hoisted(() => ({
	handlers: new Map<string, Handler>(),
	showOpenDialog: vi.fn()
}));
vi.mock('electron', () => ({
	app: { isPackaged: false, getPath: () => directory },
	dialog: { showOpenDialog },
	ipcMain: { handle: (name: string, handler: Handler) => handlers.set(name, handler) }
}));

let directory: string;

beforeEach(() => {
	directory = fs.mkdtempSync(path.join(os.tmpdir(), 'praisedeck-db-test-'));
	vi.stubEnv('PRAISEDECK_DB_PATH', path.join(directory, 'test.db'));
	initDatabase();
	registerDbHandlers();
	registerOperationHandlers();
});

afterEach(() => {
	closeDatabase();
	handlers.clear();
	showOpenDialog.mockReset();
	vi.unstubAllEnvs();
	fs.rmSync(directory, { recursive: true, force: true });
});

function invoke(name: string, ...args: unknown[]) {
	return handlers.get(name)!({ senderFrame: { url: 'app://localhost/' } }, ...args);
}

function pickImport(name: string, content: string) {
	const filePath = path.join(directory, name);
	fs.writeFileSync(filePath, content);
	showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [filePath] });
	return filePath;
}

test('trusts only the app origin and the configured origin in development', () => {
	vi.stubEnv('ELECTRON_RENDERER_URL', 'http://127.0.0.1:5174');
	vi.stubEnv('CHURCH_PRESENTATION_FORCE_PACKAGED_RUNTIME', '0');
	expect(isTrustedRendererUrl('app://localhost/live')).toBe(true);
	expect(isTrustedRendererUrl('app://elsewhere/live')).toBe(false);
	expect(isTrustedRendererUrl('http://127.0.0.1:5174/live')).toBe(true);
	expect(isTrustedRendererUrl('http://127.0.0.1:5173/live')).toBe(false);
	vi.stubEnv('CHURCH_PRESENTATION_FORCE_PACKAGED_RUNTIME', '1');
	expect(isTrustedRendererUrl('http://127.0.0.1:5174/live')).toBe(false);
});

test('creating or updating a lyrics default preserves the Bible default', async () => {
	const bible = (await invoke('db:themes:create', {
		name: 'Test Bible',
		type: 'bible',
		is_default: 1
	})) as { id: string };
	const first = (await invoke('db:themes:create', {
		name: 'First lyrics',
		type: 'lyrics',
		is_default: 1
	})) as { id: string };
	const next = (await invoke('db:themes:create', { name: 'Next lyrics', type: 'lyrics' })) as {
		id: string;
	};
	expect(await invoke('db:themes:get', first.id)).toMatchObject({ is_default: 1 });
	await invoke('db:themes:update', next.id, { is_default: 1 });
	expect(await invoke('db:themes:get', next.id)).toMatchObject({ is_default: 1 });
	expect(await invoke('db:themes:get', first.id)).toMatchObject({ is_default: 0 });
	expect(await invoke('db:themes:get', bible.id)).toMatchObject({ is_default: 1 });
});

test('imports service and slide records with absent themes and retains video fit', () => {
	const db = getRawDb();
	expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
	insertServiceBundle(db, {
		version: 1,
		exportedAt: 0,
		service: {
			id: 'source-service',
			name: 'Foreign Theme Service',
			date: null,
			is_template: 0,
			is_archived: 0,
			created_at: 0,
			updated_at: 0,
			items: [
				{
					id: 'source-item',
					service_id: 'source-service',
					sequence_order: 0,
					item_type: 'video',
					library_song_id: null,
					theme_id: 'missing-item-theme',
					snapshot_title: 'Foreign Theme Item',
					snapshot_data: null,
					custom_data: null,
					created_at: 0
				}
			]
		},
		songs: [],
		bibles: [],
		media: [
			{
				id: 'media',
				name: 'Imported Fit Test',
				file_path: '/video.mp4',
				media_type: 'video',
				subtitle_path: null,
				subtitle_source_path: null,
				subtitle_offset_ms: 0,
				subtitle_position: 'bottom',
				video_fit: 'cover',
				mime_type: null,
				width: null,
				height: null,
				duration: null,
				file_size: null,
				file_hash: null,
				last_verified_at: null,
				created_at: 0
			}
		],
		slideGroups: [
			{
				id: 'group',
				name: 'Foreign Theme Group',
				created_at: 0,
				updated_at: 0,
				slides: [
					{
						id: 'slide',
						group_id: 'group',
						sequence_order: 0,
						layout: 'body',
						title: 'Foreign Theme Slide',
						body: null,
						background_color: null,
						background_image_path: null,
						background_fit: null,
						background_position: null,
						background_overlay_opacity: null,
						text_color: null,
						font_family: null,
						font_size: null,
						text_align: null,
						padding: null,
						theme_id: 'missing-slide-theme'
					}
				]
			}
		]
	});
	expect(
		db
			.prepare('SELECT theme_id FROM service_items WHERE snapshot_title = ?')
			.get('Foreign Theme Item')
	).toEqual({ theme_id: null });
	expect(
		db.prepare('SELECT theme_id FROM slides WHERE title = ?').get('Foreign Theme Slide')
	).toEqual({ theme_id: null });
	expect(
		db.prepare('SELECT video_fit FROM media_items WHERE name = ?').get('Imported Fit Test')
	).toEqual({ video_fit: 'cover' });
});

test('invalid reorder rolls back changes and never edits another service', async () => {
	const db = getRawDb();
	db.exec(`
		INSERT INTO services (id, name, created_at, updated_at) VALUES
			('own', 'Own service', 0, 0), ('other', 'Other service', 0, 0);
		INSERT INTO service_items (id, service_id, item_type, sequence_order, created_at) VALUES
			('a', 'own', 'slide_group', 0, 0), ('b', 'own', 'slide_group', 1, 0),
			('foreign', 'other', 'slide_group', 0, 0);
	`);
	await expect(invoke('db:serviceItems:reorder', 'own', ['b', 'foreign'])).rejects.toThrow(
		/changed/i
	);
	const order = db.prepare(
		"SELECT id, sequence_order FROM service_items WHERE service_id IN ('own', 'other') ORDER BY id"
	);
	expect(order.all()).toEqual([
		{ id: 'a', sequence_order: 0 },
		{ id: 'b', sequence_order: 1 },
		{ id: 'foreign', sequence_order: 0 }
	]);
	await invoke('db:serviceItems:reorder', 'own', ['b', 'a']);
	expect(order.all()).toEqual([
		{ id: 'a', sequence_order: 1 },
		{ id: 'b', sequence_order: 0 },
		{ id: 'foreign', sequence_order: 0 }
	]);
});

test('removes referenced library records while preserving the service and its lyrics', async () => {
	const db = getRawDb();
	db.exec(`
		INSERT INTO themes (id, name, type, created_at) VALUES ('theme', 'Preset', 'lyrics', 0);
		INSERT INTO songs (id, title, preferred_theme_id, raw_lyrics, created_at, updated_at)
			VALUES ('song', 'Library song', 'theme', 'Saved lyrics', 0, 0);
		INSERT INTO song_sections (id, song_id, section_type, sequence_order, lyrics)
			VALUES ('section', 'song', 'verse', 0, 'Saved lyrics');
		INSERT INTO services (id, name, created_at, updated_at) VALUES ('service', 'Service', 0, 0);
		INSERT INTO service_items (id, service_id, item_type, sequence_order, library_song_id, theme_id, created_at)
			VALUES ('item', 'service', 'song', 0, 'song', 'theme', 0);
		INSERT INTO slide_groups (id, name, created_at, updated_at) VALUES ('group', 'Group', 0, 0);
		INSERT INTO slides (id, group_id, sequence_order, layout, theme_id)
			VALUES ('slide', 'group', 0, 'body', 'theme');
	`);
	await invoke('db:themes:delete', 'theme');
	expect(db.prepare("SELECT preferred_theme_id FROM songs WHERE id = 'song'").get()).toEqual({
		preferred_theme_id: null
	});
	expect(db.prepare("SELECT theme_id FROM slides WHERE id = 'slide'").get()).toEqual({
		theme_id: null
	});

	await invoke('db:songs:delete', 'song');
	const item = db
		.prepare("SELECT library_song_id, theme_id, snapshot_data FROM service_items WHERE id = 'item'")
		.get() as {
		library_song_id: string | null;
		theme_id: string | null;
		snapshot_data: string;
	};
	expect(item).toMatchObject({ library_song_id: null, theme_id: null });
	expect(JSON.parse(item.snapshot_data)).toMatchObject({
		title: 'Library song',
		sections: [expect.objectContaining({ lyrics: 'Saved lyrics' })]
	});
});

test('subtitle edits preserve per-item settings and a failed linked write rolls back', async () => {
	const db = getRawDb();
	db.exec(`
		INSERT INTO media_items (id, name, file_path, media_type, subtitle_offset_ms, created_at)
			VALUES ('media', 'Video', '/media.mp4', 'video', -250, 0);
		INSERT INTO services (id, name, created_at, updated_at) VALUES ('service', 'Service', 0, 0);
		INSERT INTO service_items (id, service_id, item_type, sequence_order, custom_data, created_at) VALUES
			('item', 'service', 'video', 0, '{"mediaId":"media","subtitleOffsetMs":750,"subtitlePosition":"top"}', 0),
			('legacy', 'service', 'video', 1, 'old unparseable data', 0);
	`);
	const subtitlePath = path.join(directory, 'subtitles.vtt');
	fs.writeFileSync(subtitlePath, 'WEBVTT');
	const currentItem = db.prepare("SELECT custom_data FROM service_items WHERE id = 'item'").pluck();
	await expect(invoke('db:media:setSubtitle', 'media', { subtitlePath })).resolves.toMatchObject({
		subtitle_path: subtitlePath,
		subtitle_offset_ms: -250
	});
	expect(JSON.parse(currentItem.get() as string)).toMatchObject({
		subtitleOffsetMs: 750,
		subtitlePosition: 'top',
		subtitlePath
	});

	db.exec(`CREATE TRIGGER linked_write_failure BEFORE UPDATE ON service_items WHEN old.id = 'item'
		BEGIN SELECT RAISE(ABORT, 'linked write failed'); END`);
	await expect(invoke('db:media:setVideoFit', 'media', 'cover')).rejects.toThrow(
		/linked write failed/i
	);
	expect(db.prepare("SELECT video_fit FROM media_items WHERE id = 'media'").pluck().get()).toBe(
		'contain'
	);
	expect(JSON.parse(currentItem.get() as string)).not.toHaveProperty('videoFit');
});

test('imports labeled song sections and reports only inserted songs', async () => {
	const sections = ['Verse 1', 'Chorus', 'Bridge', 'Tag', 'Ending'];
	pickImport(
		'songs.txt',
		[
			'Title: Sunday song',
			...sections.map((section, index) => `[${section}]\r\nWords ${index + 1}`),
			'Title: no lyrics'
		].join('\r\n\r\n')
	);
	await expect(invoke('ops:importSongsText')).resolves.toMatchObject({
		message: 'Imported 1 song.'
	});
	expect(
		getRawDb()
			.prepare(
				`
		SELECT section_type, section_label, lyrics FROM song_sections
		WHERE song_id = (SELECT id FROM songs WHERE title = 'Sunday song') ORDER BY sequence_order
	`
			)
			.all()
	).toEqual(
		sections.map((label, index) => ({
			section_type: label.toLowerCase().split(' ')[0],
			section_label: label,
			lyrics: `Words ${index + 1}`
		}))
	);
});

test('validates design imports before protecting each type’s default and linking slides', async () => {
	const bible = (await invoke('db:themes:create', {
		name: 'Keep Bible',
		type: 'bible',
		is_default: 1
	})) as { id: string };
	const payload = {
		version: 1,
		themes: [
			{ id: 'lyrics', name: 'New lyrics', type: 'lyrics', is_default: 1, created_at: null },
			{ id: null, name: 'No exported id', type: 'default' }
		],
		slideGroups: [{ name: 'Imported style', slides: [{ body: 'Words', theme_id: 'lyrics' }] }]
	};
	const importPath = pickImport(
		'design.json',
		JSON.stringify({
			...payload,
			slideGroups: [{ name: 'Broken', slides: [null] }]
		})
	);
	await expect(invoke('ops:importDesignAssets')).rejects.toThrow(/slide 1/i);
	fs.writeFileSync(importPath, JSON.stringify(payload));
	await expect(invoke('ops:importDesignAssets')).resolves.toMatchObject({ success: true });
	expect(await invoke('db:themes:get', bible.id)).toMatchObject({ is_default: 1 });
	expect(
		getRawDb()
			.prepare(
				`
		SELECT themes.name, themes.is_default FROM slides JOIN themes ON themes.id = slides.theme_id
		WHERE slides.body = 'Words'
	`
			)
			.all()
	).toEqual([{ name: 'New lyrics (imported)', is_default: 1 }]);

	fs.truncateSync(importPath, 16 * 1024 ** 2 + 1);
	await expect(invoke('ops:importDesignAssets')).rejects.toThrow(/16 MB/);
});
