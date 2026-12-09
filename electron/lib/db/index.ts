import crypto from 'node:crypto';
import { app } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from '../../../src/lib/db/schema';

export type DB = BetterSQLite3Database<typeof schema>;

let dbInstance: Database.Database | null = null;
let drizzleInstance: DB | null = null;
let accessPaused: string | null = null;

export function assertDatabaseAvailable() {
	if (accessPaused) throw new Error(accessPaused);
}

export function pauseDatabaseAccess(message: string) {
	assertDatabaseAvailable();
	accessPaused = message;
	return () => {
		accessPaused = null;
	};
}

function hasUserContent(dbPath: string): boolean {
	if (!fs.existsSync(dbPath)) return false;
	let db: Database.Database | null = null;
	try {
		db = new Database(dbPath, { readonly: true, fileMustExist: true });
		const tables = db
			.prepare(
				`SELECT name
				 FROM sqlite_master
				 WHERE type = 'table'
				 AND name IN ('services', 'songs', 'media_items', 'slide_groups', 'bibles')`
			)
			.all() as { name: string }[];
		for (const table of tables) {
			const row = db.prepare(`SELECT COUNT(*) AS count FROM ${table.name}`).get() as {
				count: number;
			};
			if (row.count > 0) return true;
		}
		return false;
	} catch {
		return false;
	} finally {
		db?.close();
	}
}

export function getDatabasePath(): string {
	if (process.env.PRAISEDECK_DB_PATH) {
		return process.env.PRAISEDECK_DB_PATH;
	}
	if (process.env.CHURCH_PRESENTATION_DB_PATH) {
		return process.env.CHURCH_PRESENTATION_DB_PATH;
	}
	if (app.isPackaged) {
		const dbPath = path.join(app.getPath('userData'), 'praisedeck.db');
		const legacyDbPath = [
			path.join(app.getPath('appData'), 'Church Presentation App', 'church-presentation-app.db'),
			path.join(app.getPath('appData'), 'church-presentation-app', 'church-presentation-app.db')
		].find((candidate) => fs.existsSync(candidate) && hasUserContent(candidate));
		if (legacyDbPath && !hasUserContent(dbPath)) {
			fs.mkdirSync(path.dirname(dbPath), { recursive: true });
			fs.copyFileSync(legacyDbPath, dbPath);
		}
		return dbPath;
	}
	return path.join(process.cwd(), 'local.db');
}

function createTables(db: Database.Database) {
	db.exec(`
		CREATE TABLE IF NOT EXISTS themes (
			id TEXT PRIMARY KEY,
			name TEXT NOT NULL,
			type TEXT NOT NULL DEFAULT 'default',
			background_color TEXT DEFAULT '#151217',
			background_image_path TEXT,
			text_color TEXT DEFAULT '#faf7f2',
			font_family TEXT DEFAULT 'Inter, Segoe UI, system-ui, sans-serif',
			font_size TEXT DEFAULT '2.75rem',
			text_align TEXT DEFAULT 'center',
			padding TEXT DEFAULT '72px 88px',
			is_default INTEGER NOT NULL DEFAULT 0,
			created_at INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS songs (
			id TEXT PRIMARY KEY,
			title TEXT NOT NULL,
			alternate_title TEXT,
			author TEXT,
			copyright TEXT,
			ccli_number TEXT,
			key TEXT,
			tempo TEXT,
			notes TEXT,
			preferred_theme_id TEXT REFERENCES themes(id),
			raw_lyrics TEXT NOT NULL DEFAULT '',
			created_at INTEGER NOT NULL,
			updated_at INTEGER NOT NULL,
			last_used_at INTEGER
		);

		CREATE TABLE IF NOT EXISTS song_sections (
			id TEXT PRIMARY KEY,
			song_id TEXT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
			section_type TEXT NOT NULL,
			section_label TEXT,
			sequence_order INTEGER NOT NULL,
			lyrics TEXT NOT NULL
		);

		CREATE TABLE IF NOT EXISTS services (
			id TEXT PRIMARY KEY,
			name TEXT NOT NULL,
			date TEXT,
			is_template INTEGER NOT NULL DEFAULT 0,
			is_archived INTEGER NOT NULL DEFAULT 0,
			created_at INTEGER NOT NULL,
			updated_at INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS service_items (
			id TEXT PRIMARY KEY,
			service_id TEXT NOT NULL REFERENCES services(id) ON DELETE CASCADE,
			sequence_order INTEGER NOT NULL,
			item_type TEXT NOT NULL,
			library_song_id TEXT REFERENCES songs(id),
			snapshot_title TEXT,
			snapshot_data TEXT,
			custom_data TEXT,
			theme_id TEXT REFERENCES themes(id),
			created_at INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS service_item_overrides (
			id TEXT PRIMARY KEY,
			service_item_id TEXT NOT NULL REFERENCES service_items(id) ON DELETE CASCADE,
			override_type TEXT NOT NULL,
			override_value TEXT NOT NULL
		);

		CREATE TABLE IF NOT EXISTS media_items (
			id TEXT PRIMARY KEY,
			name TEXT NOT NULL,
			file_path TEXT NOT NULL,
			media_type TEXT NOT NULL,
			subtitle_path TEXT,
			subtitle_source_path TEXT,
			subtitle_offset_ms INTEGER NOT NULL DEFAULT 0,
			subtitle_position TEXT NOT NULL DEFAULT 'bottom',
			mime_type TEXT,
			width INTEGER,
			height INTEGER,
			duration REAL,
			file_size INTEGER,
			file_hash TEXT,
			last_verified_at INTEGER,
			created_at INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS slide_groups (
			id TEXT PRIMARY KEY,
			name TEXT NOT NULL,
			created_at INTEGER NOT NULL,
			updated_at INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS slides (
			id TEXT PRIMARY KEY,
			group_id TEXT NOT NULL REFERENCES slide_groups(id) ON DELETE CASCADE,
			sequence_order INTEGER NOT NULL,
			layout TEXT NOT NULL,
			title TEXT,
			body TEXT,
			background_color TEXT,
			background_image_path TEXT,
			background_fit TEXT DEFAULT 'cover',
			background_position TEXT DEFAULT 'center',
			background_overlay_opacity INTEGER DEFAULT 42,
			text_color TEXT,
			font_family TEXT,
			font_size TEXT,
			text_align TEXT,
			padding TEXT,
			theme_id TEXT REFERENCES themes(id)
		);

		CREATE TABLE IF NOT EXISTS bibles (
			id TEXT PRIMARY KEY,
			name TEXT NOT NULL,
			abbreviation TEXT NOT NULL,
			language TEXT,
			source_format TEXT,
			license_note TEXT,
			imported_at INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS bible_books (
			id TEXT PRIMARY KEY,
			bible_id TEXT NOT NULL REFERENCES bibles(id) ON DELETE CASCADE,
			canonical_order INTEGER NOT NULL,
			code TEXT,
			name TEXT NOT NULL,
			short_name TEXT
		);

		CREATE TABLE IF NOT EXISTS bible_verses (
			id TEXT PRIMARY KEY,
			bible_id TEXT NOT NULL REFERENCES bibles(id) ON DELETE CASCADE,
			book_id TEXT NOT NULL REFERENCES bible_books(id) ON DELETE CASCADE,
			chapter INTEGER NOT NULL,
			verse INTEGER NOT NULL,
			text TEXT NOT NULL,
			heading TEXT,
			paragraph_marker INTEGER DEFAULT 0
		);

		CREATE TABLE IF NOT EXISTS output_settings (
			id TEXT PRIMARY KEY,
			key TEXT NOT NULL UNIQUE,
			value TEXT NOT NULL
		);

		CREATE TABLE IF NOT EXISTS output_display_preferences (
			id TEXT PRIMARY KEY,
			display_label TEXT,
			display_id INTEGER,
			bounds_x INTEGER,
			bounds_y INTEGER,
			bounds_width INTEGER,
			bounds_height INTEGER,
			is_fullscreen INTEGER NOT NULL DEFAULT 1,
			updated_at INTEGER NOT NULL
		);

		CREATE INDEX IF NOT EXISTS song_sections_song_sequence ON song_sections(song_id, sequence_order);
		CREATE INDEX IF NOT EXISTS service_items_service_sequence ON service_items(service_id, sequence_order);
		CREATE INDEX IF NOT EXISTS slides_group_sequence ON slides(group_id, sequence_order);
		CREATE INDEX IF NOT EXISTS bible_books_bible_order ON bible_books(bible_id, canonical_order);
		CREATE INDEX IF NOT EXISTS bible_verses_reference ON bible_verses(bible_id, book_id, chapter, verse);
	`);
}

function ensureColumn(db: Database.Database, table: string, column: string, definition: string) {
	const columns = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
	if (columns.some((entry) => entry.name === column)) return;
	db.prepare(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`).run();
}

export function migrateSchema(db: Database.Database) {
	ensureColumn(db, 'themes', 'background_image_path', 'TEXT');
	ensureColumn(db, 'themes', 'background_fit', 'TEXT');
	ensureColumn(db, 'themes', 'background_position', 'TEXT');
	ensureColumn(db, 'themes', 'background_overlay_opacity', 'INTEGER');
	ensureColumn(db, 'songs', 'preferred_theme_id', 'TEXT REFERENCES themes(id)');
	ensureColumn(db, 'services', 'is_template', 'INTEGER NOT NULL DEFAULT 0');
	ensureColumn(db, 'services', 'is_archived', 'INTEGER NOT NULL DEFAULT 0');
	ensureColumn(db, 'services', 'presenter_notes', "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, 'services', 'presenter_duration_minutes', 'INTEGER NOT NULL DEFAULT 30');
	ensureColumn(db, 'media_items', 'subtitle_path', 'TEXT');
	ensureColumn(db, 'media_items', 'subtitle_source_path', 'TEXT');
	ensureColumn(db, 'media_items', 'subtitle_offset_ms', 'INTEGER NOT NULL DEFAULT 0');
	ensureColumn(db, 'media_items', 'subtitle_position', "TEXT NOT NULL DEFAULT 'bottom'");
	ensureColumn(db, 'media_items', 'video_fit', "TEXT NOT NULL DEFAULT 'contain'");
	ensureColumn(db, 'media_items', 'mime_type', 'TEXT');
	ensureColumn(db, 'media_items', 'width', 'INTEGER');
	ensureColumn(db, 'media_items', 'height', 'INTEGER');
	ensureColumn(db, 'media_items', 'duration', 'REAL');
	ensureColumn(db, 'media_items', 'file_size', 'INTEGER');
	ensureColumn(db, 'media_items', 'file_hash', 'TEXT');
	ensureColumn(db, 'media_items', 'last_verified_at', 'INTEGER');
	ensureColumn(db, 'slides', 'background_fit', "TEXT DEFAULT 'cover'");
	ensureColumn(db, 'slides', 'background_position', "TEXT DEFAULT 'center'");
	ensureColumn(db, 'slides', 'background_overlay_opacity', 'INTEGER DEFAULT 42');
	ensureColumn(db, 'slides', 'text_color', 'TEXT');
	ensureColumn(db, 'slides', 'font_family', 'TEXT');
	ensureColumn(db, 'slides', 'font_size', 'TEXT');
	ensureColumn(db, 'slides', 'text_align', 'TEXT');
	ensureColumn(db, 'slides', 'padding', 'TEXT');
	ensureColumn(db, 'slides', 'theme_id', 'TEXT REFERENCES themes(id)');
	ensureColumn(db, 'bible_verses', 'heading', 'TEXT');
	ensureColumn(db, 'bible_verses', 'paragraph_marker', 'INTEGER DEFAULT 0');
	ensureColumn(db, 'output_display_preferences', 'display_label', 'TEXT');
	ensureColumn(db, 'output_display_preferences', 'display_id', 'INTEGER');
	ensureColumn(db, 'output_display_preferences', 'bounds_x', 'INTEGER');
	ensureColumn(db, 'output_display_preferences', 'bounds_y', 'INTEGER');
	ensureColumn(db, 'output_display_preferences', 'bounds_width', 'INTEGER');
	ensureColumn(db, 'output_display_preferences', 'bounds_height', 'INTEGER');
	ensureColumn(db, 'output_display_preferences', 'is_fullscreen', 'INTEGER NOT NULL DEFAULT 1');
}

const DEMO_SERVICE_NAME = 'Demo Service - Classic Hymns';
const DEMO_CONTENT_NOTE = 'Demo service hymn. Public domain text.';
const DEMO_IMAGE_NAME = 'demo-stained-glass-cross.svg';

function demoImageSvg(): string {
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" role="img" aria-label="Stained glass cross at sunrise">
  <defs>
    <linearGradient id="sky" x1="0" x2="1" y1="0" y2="1">
      <stop offset="0" stop-color="#12263a"/>
      <stop offset="0.48" stop-color="#315c72"/>
      <stop offset="1" stop-color="#d7a35a"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="47%" r="46%">
      <stop offset="0" stop-color="#fff5c2" stop-opacity="0.88"/>
      <stop offset="0.5" stop-color="#f0b35f" stop-opacity="0.28"/>
      <stop offset="1" stop-color="#0e1a28" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1600" height="900" fill="url(#sky)"/>
  <rect width="1600" height="900" fill="url(#glow)"/>
  <path d="M0 690 C300 610 520 650 735 590 C970 525 1195 575 1600 485 L1600 900 L0 900 Z" fill="#050b12" opacity="0.72"/>
  <g stroke="#f8e8b0" stroke-opacity="0.34" stroke-width="4">
    <path d="M90 0 L415 900"/>
    <path d="M385 0 L615 900"/>
    <path d="M950 0 L850 900"/>
    <path d="M1510 0 L1245 900"/>
    <path d="M0 185 H1600"/>
    <path d="M0 388 H1600"/>
    <path d="M0 618 H1600"/>
  </g>
  <g>
    <rect x="750" y="150" width="100" height="590" rx="18" fill="#f8f0d2"/>
    <rect x="525" y="300" width="550" height="105" rx="18" fill="#f8f0d2"/>
    <rect x="770" y="170" width="60" height="550" rx="12" fill="#8f6c31" opacity="0.35"/>
    <rect x="545" y="320" width="510" height="65" rx="12" fill="#8f6c31" opacity="0.25"/>
  </g>
</svg>`;
}

function ensureDemoImagePath(): string {
	const mediaDir = path.join(app.getPath('userData'), 'demo-media');
	fs.mkdirSync(mediaDir, { recursive: true });
	const imagePath = path.join(mediaDir, DEMO_IMAGE_NAME);
	fs.writeFileSync(imagePath, demoImageSvg(), 'utf8');
	return imagePath;
}

function demoTheme(
	name: string,
	backgroundImagePath?: string,
	overrides: Record<string, unknown> = {}
) {
	return {
		id: `demo-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
		name,
		type: 'sermon',
		background_color: '#111827',
		background_image_path: backgroundImagePath ?? null,
		background_fit: 'cover',
		background_position: 'center',
		background_overlay_opacity: backgroundImagePath ? 56 : 0,
		text_color: '#fff7ed',
		font_family: 'Inter, Segoe UI, system-ui, sans-serif',
		font_size: '3rem',
		text_align: 'center',
		padding: '72px 88px',
		is_default: 0,
		created_at: 0,
		...overrides
	};
}

function demoTextSlide(
	title: string,
	body: string,
	backgroundImagePath?: string,
	overrides: Record<string, unknown> = {}
) {
	return {
		type: 'text',
		title,
		body: `${title}\n\n${body}`,
		theme: demoTheme(title, backgroundImagePath, overrides)
	};
}

function demoBibleSlide(reference: string, body: string) {
	return {
		type: 'bible',
		title: reference,
		body,
		reference,
		translation: 'KJV',
		theme: demoTheme(`Bible ${reference}`, undefined, {
			type: 'bible',
			background_color: '#101820',
			text_color: '#fffaf0',
			font_family: 'Georgia, Cambria, "DejaVu Serif", "Times New Roman", serif',
			font_size: '2.65rem',
			padding: '78px 96px'
		})
	};
}

function insertDemoSong(
	db: Database.Database,
	now: number,
	title: string,
	author: string,
	key: string,
	tempo: string,
	sections: { label: string; type: string; lyrics: string }[]
): string {
	const existing = db
		.prepare('SELECT id FROM songs WHERE title = ? AND notes = ? LIMIT 1')
		.get(title, DEMO_CONTENT_NOTE) as { id: string } | undefined;
	if (existing) return existing.id;
	const songId = crypto.randomUUID();
	const rawLyrics = sections.map((section) => `[${section.label}]\n${section.lyrics}`).join('\n\n');
	db.prepare(
		`INSERT INTO songs
		 (id, title, alternate_title, author, copyright, ccli_number, key, tempo, notes, raw_lyrics, created_at, updated_at, last_used_at)
		 VALUES (?, ?, NULL, ?, 'Public domain', NULL, ?, ?, ?, ?, ?, ?, NULL)`
	).run(songId, title, author, key, tempo, DEMO_CONTENT_NOTE, rawLyrics, now, now);
	for (const [index, section] of sections.entries()) {
		db.prepare(
			`INSERT INTO song_sections (id, song_id, section_type, section_label, sequence_order, lyrics)
			 VALUES (?, ?, ?, ?, ?, ?)`
		).run(crypto.randomUUID(), songId, section.type, section.label, index, section.lyrics);
	}
	return songId;
}

function insertDemoSlideGroup(
	db: Database.Database,
	now: number,
	name: string,
	slides: {
		title: string;
		body: string;
		backgroundImagePath?: string;
		fontSize?: string;
		textAlign?: string;
	}[]
): { id: string; slides: unknown[] } {
	const groupId = crypto.randomUUID();
	db.prepare(
		`INSERT INTO slide_groups (id, name, created_at, updated_at)
		 VALUES (?, ?, ?, ?)`
	).run(groupId, name, now, now);
	for (const [index, slide] of slides.entries()) {
		db.prepare(
			`INSERT INTO slides
			 (id, group_id, sequence_order, layout, title, body, background_color, background_image_path, background_fit, background_position, background_overlay_opacity, text_color, font_family, font_size, text_align, padding, theme_id)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'cover', 'center', ?, '#fff7ed', 'Inter, Segoe UI, system-ui, sans-serif', ?, ?, '72px 88px', NULL)`
		).run(
			crypto.randomUUID(),
			groupId,
			index,
			index === 0 ? 'title' : 'body',
			slide.title,
			slide.body,
			'#111827',
			slide.backgroundImagePath ?? null,
			slide.backgroundImagePath ? 56 : 0,
			slide.fontSize ?? '3rem',
			slide.textAlign ?? 'center'
		);
	}
	return {
		id: groupId,
		slides: slides.map((slide) =>
			demoTextSlide(slide.title, slide.body, slide.backgroundImagePath, {
				font_size: slide.fontSize ?? '3rem',
				text_align: slide.textAlign ?? 'center'
			})
		)
	};
}

function insertDemoServiceItem(
	db: Database.Database,
	now: number,
	serviceId: string,
	sequenceOrder: number,
	item: {
		type: string;
		title: string;
		songId?: string | null;
		snapshotData?: string | null;
		customData?: string | null;
	}
) {
	db.prepare(
		`INSERT INTO service_items
		 (id, service_id, sequence_order, item_type, library_song_id, snapshot_title, snapshot_data, custom_data, theme_id, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`
	).run(
		crypto.randomUUID(),
		serviceId,
		sequenceOrder,
		item.type,
		item.songId ?? null,
		item.title,
		item.snapshotData ?? null,
		item.customData ?? null,
		now
	);
}

function seedDemoService(db: Database.Database) {
	const existing = db
		.prepare(
			`SELECT services.id, COUNT(service_items.id) AS item_count
			 FROM services
			 LEFT JOIN service_items ON service_items.service_id = services.id
			 WHERE services.name = ? AND services.is_archived = 0
			 GROUP BY services.id
			 ORDER BY services.updated_at DESC
			 LIMIT 1`
		)
		.get(DEMO_SERVICE_NAME) as { id: string; item_count: number } | undefined;
	if (existing && existing.item_count >= 8) return;

	const now = Date.now();
	const imagePath = ensureDemoImagePath();
	const imageStat = fs.statSync(imagePath);
	const serviceId = existing?.id ?? crypto.randomUUID();

	const insert = db.transaction(() => {
		if (existing) {
			db.prepare('DELETE FROM service_items WHERE service_id = ?').run(existing.id);
		} else {
			db.prepare(
				`INSERT INTO services (id, name, date, is_template, is_archived, created_at, updated_at)
				 VALUES (?, ?, ?, 0, 0, ?, ?)`
			).run(serviceId, DEMO_SERVICE_NAME, new Date().toISOString().slice(0, 10), now, now);
		}

		const imageMediaId = crypto.randomUUID();
		db.prepare(
			`INSERT INTO media_items
			 (id, name, file_path, media_type, subtitle_path, subtitle_source_path, subtitle_offset_ms, subtitle_position, mime_type, width, height, duration, file_size, file_hash, last_verified_at, created_at)
			 VALUES (?, ?, ?, 'image', NULL, NULL, 0, 'bottom', 'image/svg+xml', 1600, 900, NULL, ?, NULL, ?, ?)`
		).run(imageMediaId, DEMO_IMAGE_NAME, imagePath, imageStat.size, now, now);

		const amazingGraceId = insertDemoSong(
			db,
			now,
			'Amazing Grace',
			'John Newton',
			'G',
			'Reflective, 76 BPM',
			[
				{
					label: 'Verse 1',
					type: 'verse',
					lyrics:
						'Amazing grace! how sweet the sound\nThat saved a wretch like me!\nI once was lost, but now am found;\nWas blind, but now I see.'
				},
				{
					label: 'Verse 2',
					type: 'verse',
					lyrics:
						"'Twas grace that taught my heart to fear,\nAnd grace my fears relieved;\nHow precious did that grace appear\nThe hour I first believed!"
				},
				{
					label: 'Verse 3',
					type: 'verse',
					lyrics:
						"Through many dangers, toils, and snares,\nI have already come;\n'Tis grace hath brought me safe thus far,\nAnd grace will lead me home."
				}
			]
		);
		const holyHolyHolyId = insertDemoSong(
			db,
			now,
			'Holy, Holy, Holy',
			'Reginald Heber',
			'D',
			'Majestic, 72 BPM',
			[
				{
					label: 'Verse 1',
					type: 'verse',
					lyrics:
						'Holy, holy, holy! Lord God Almighty!\nEarly in the morning our song shall rise to Thee;\nHoly, holy, holy! Merciful and mighty!\nGod in three Persons, blessed Trinity!'
				},
				{
					label: 'Verse 2',
					type: 'verse',
					lyrics:
						'Holy, holy, holy! all the saints adore Thee,\nCasting down their golden crowns around the glassy sea;\nCherubim and seraphim falling down before Thee,\nWhich wert, and art, and evermore shalt be.'
				},
				{
					label: 'Verse 3',
					type: 'verse',
					lyrics:
						'Holy, holy, holy! though the darkness hide Thee,\nThough the eye of sinful man Thy glory may not see,\nOnly Thou art holy; there is none beside Thee,\nPerfect in power, in love, and purity.'
				}
			]
		);
		const doxologyId = insertDemoSong(db, now, 'Doxology', 'Thomas Ken', 'G', 'Steady, 80 BPM', [
			{
				label: 'Doxology',
				type: 'ending',
				lyrics:
					'Praise God, from whom all blessings flow;\nPraise Him, all creatures here below;\nPraise Him above, ye heavenly host;\nPraise Father, Son, and Holy Ghost. Amen.'
			}
		]);

		const welcome = insertDemoSlideGroup(db, now, 'Demo Welcome Slides', [
			{
				title: 'Welcome to Sunday Worship',
				body: 'Classic hymns, scripture, prayer, and a quiet response.',
				backgroundImagePath: imagePath
			},
			{
				title: 'Gathered to Worship',
				body: 'Sing together\nHear the Word\nRespond in prayer',
				backgroundImagePath: imagePath,
				fontSize: '2.7rem'
			}
		]);
		const sermon = insertDemoSlideGroup(db, now, 'Demo Sermon Notes', [
			{
				title: 'Sermon',
				body: 'Grace That Leads Us Home',
				backgroundImagePath: imagePath
			},
			{
				title: 'Today in the Word',
				body: 'Grace finds us\nGrace teaches us\nGrace leads us home',
				fontSize: '2.6rem',
				textAlign: 'left'
			},
			{
				title: 'Response Prayer',
				body: 'Lord, teach our hearts to trust Your grace and walk in Your peace.',
				backgroundImagePath: imagePath,
				fontSize: '2.55rem'
			}
		]);

		insertDemoServiceItem(db, now, serviceId, 0, {
			type: 'slide_group',
			title: 'Welcome and Call to Worship',
			customData: JSON.stringify({ slideGroupId: welcome.id, slides: welcome.slides })
		});
		insertDemoServiceItem(db, now, serviceId, 1, {
			type: 'bible',
			title: 'Psalm 100:1-2',
			customData: JSON.stringify({
				reference: 'Psalm 100:1-2',
				translation: 'KJV',
				slides: [
					demoBibleSlide(
						'Psalm 100:1-2',
						'1 Make a joyful noise unto the LORD, all ye lands.\n2 Serve the LORD with gladness: come before his presence with singing.'
					)
				]
			})
		});
		insertDemoServiceItem(db, now, serviceId, 2, {
			type: 'song',
			title: 'Amazing Grace',
			songId: amazingGraceId,
			snapshotData: JSON.stringify({ title: 'Amazing Grace' })
		});
		insertDemoServiceItem(db, now, serviceId, 3, {
			type: 'song',
			title: 'Holy, Holy, Holy',
			songId: holyHolyHolyId,
			snapshotData: JSON.stringify({ title: 'Holy, Holy, Holy' })
		});
		insertDemoServiceItem(db, now, serviceId, 4, {
			type: 'bible',
			title: 'John 3:16-17',
			customData: JSON.stringify({
				reference: 'John 3:16-17',
				translation: 'KJV',
				slides: [
					demoBibleSlide(
						'John 3:16-17',
						'16 For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.\n17 For God sent not his Son into the world to condemn the world; but that the world through him might be saved.'
					)
				]
			})
		});
		insertDemoServiceItem(db, now, serviceId, 5, {
			type: 'image',
			title: 'Reflection Image',
			customData: JSON.stringify({ filePath: imagePath, mediaId: imageMediaId })
		});
		insertDemoServiceItem(db, now, serviceId, 6, {
			type: 'slide_group',
			title: 'Sermon Notes and Response',
			customData: JSON.stringify({ slideGroupId: sermon.id, slides: sermon.slides })
		});
		insertDemoServiceItem(db, now, serviceId, 7, {
			type: 'song',
			title: 'Doxology',
			songId: doxologyId,
			snapshotData: JSON.stringify({ title: 'Doxology' })
		});
		insertDemoServiceItem(db, now, serviceId, 8, {
			type: 'bible',
			title: 'Numbers 6:24-26',
			customData: JSON.stringify({
				reference: 'Numbers 6:24-26',
				translation: 'KJV',
				slides: [
					demoBibleSlide(
						'Numbers 6:24-26',
						'24 The LORD bless thee, and keep thee:\n25 The LORD make his face shine upon thee, and be gracious unto thee:\n26 The LORD lift up his countenance upon thee, and give thee peace.'
					)
				]
			})
		});
		db.prepare('UPDATE services SET updated_at = ? WHERE id = ?').run(now, serviceId);
	});
	insert();
}

function seedDefaults(db: DB) {
	const existing = db.select().from(schema.themes).all();
	if (existing.length > 0) return;

	const now = Date.now();
	const defaults = [
		{
			id: crypto.randomUUID(),
			name: 'Default Lyrics',
			type: 'lyrics' as const,
			background_color: '#151217',
			text_color: '#faf7f2',
			font_family: 'Inter, Segoe UI, system-ui, sans-serif',
			font_size: '3rem',
			text_align: 'center' as const,
			padding: '72px 88px',
			is_default: 1,
			created_at: now
		},
		{
			id: crypto.randomUUID(),
			name: 'Default Bible',
			type: 'bible' as const,
			background_color: '#151217',
			text_color: '#faf7f2',
			font_family: 'Georgia, Cambria, "DejaVu Serif", "Times New Roman", serif',
			font_size: '2.75rem',
			text_align: 'center' as const,
			padding: '72px 88px',
			is_default: 1,
			created_at: now
		},
		{
			id: crypto.randomUUID(),
			name: 'Default Sermon',
			type: 'sermon' as const,
			background_color: '#151217',
			text_color: '#faf7f2',
			font_family: 'Inter, Segoe UI, system-ui, sans-serif',
			font_size: '2.5rem',
			text_align: 'left' as const,
			padding: '72px 88px',
			is_default: 1,
			created_at: now
		}
	];

	for (const t of defaults) {
		db.insert(schema.themes)
			.values({
				id: t.id,
				name: t.name,
				type: t.type,
				background_color: t.background_color,
				text_color: t.text_color,
				font_family: t.font_family,
				font_size: t.font_size,
				text_align: t.text_align,
				padding: t.padding,
				is_default: t.is_default,
				created_at: t.created_at
			})
			.run();
	}
}

export function initDatabase(): DB {
	assertDatabaseAvailable();
	if (drizzleInstance && dbInstance) return drizzleInstance;

	const dbPath = getDatabasePath();
	const dir = path.dirname(dbPath);
	if (!fs.existsSync(dir)) {
		fs.mkdirSync(dir, { recursive: true });
	}

	dbInstance = new Database(dbPath);
	dbInstance.pragma('busy_timeout = 5000');
	dbInstance.pragma('journal_mode = WAL');
	dbInstance.pragma('foreign_keys = ON');

	createTables(dbInstance);
	migrateSchema(dbInstance);
	seedDemoService(dbInstance);

	drizzleInstance = drizzle(dbInstance, { schema });
	seedDefaults(drizzleInstance);

	return drizzleInstance;
}

export function getRawDb(): Database.Database {
	assertDatabaseAvailable();
	if (!dbInstance) {
		throw new Error('Database not initialized. Call initDatabase() first.');
	}
	return dbInstance;
}

export function closeDatabase() {
	if (dbInstance) {
		dbInstance.close();
	}
	dbInstance = null;
	drizzleInstance = null;
}
