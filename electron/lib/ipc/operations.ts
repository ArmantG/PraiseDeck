import crypto from 'node:crypto';
import { assertOperatorSender } from './senders';
import { app, clipboard, dialog, ipcMain, screen } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { getDatabasePath, getRawDb, initDatabase } from '../db';
import { backupDatabaseFile, restoreDatabaseFile } from '../db/backup';
import type { prepareLibraryRestore } from '../db/library-backup';
import {
	isDatabaseJobRunning,
	runDatabaseWorker,
	startDatabaseWorker,
	withDatabaseJob
} from '../database-jobs';
import { getLogPath } from '../logging';
import { outputState } from '../output-state';
import type {
	DesignAssetsBundle,
	DiagnosticsReport,
	MediaItem,
	OperationResult,
	PreflightCheck,
	PreflightReport,
	PreflightStatus,
	Service,
	ServiceBundle,
	ServiceItem,
	Slide,
	Song,
	SongSection,
	SlideGroup,
	Theme
} from '../../../src/lib/types';
import {
	optionalInteger,
	optionalString,
	requiredId,
	validatedSlideGroupData,
	validatedTheme
} from './validation';
import { writeServiceBundleArchive } from './service-bundle-archive';

function rawDb() {
	initDatabase();
	return getRawDb();
}

function countTable(table: string): number {
	const db = rawDb();
	return (db.prepare(`SELECT COUNT(*) as count FROM ${table}`).get() as { count: number }).count;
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

function maxStatus(checks: PreflightCheck[]): PreflightStatus {
	if (checks.some((check) => check.status === 'fail')) return 'fail';
	if (checks.some((check) => check.status === 'warn')) return 'warn';
	return 'pass';
}

function getCounts(): PreflightReport['counts'] {
	return {
		services: countTable('services'),
		songs: countTable('songs'),
		media: countTable('media_items'),
		bibles: countTable('bibles'),
		slideGroups: countTable('slide_groups')
	};
}

function mapService(row: Record<string, unknown>, items: ServiceItem[]): Service {
	return {
		id: String(row.id),
		name: String(row.name),
		date: row.date ? String(row.date) : null,
		presenter_notes: String(row.presenter_notes ?? ''),
		presenter_duration_minutes: Number(row.presenter_duration_minutes ?? 30),
		is_template: Number(row.is_template ?? 0),
		is_archived: Number(row.is_archived ?? 0),
		created_at: Number(row.created_at ?? Date.now()),
		updated_at: Number(row.updated_at ?? Date.now()),
		items
	};
}

function getService(serviceId: string): Service | null {
	const db = rawDb();
	const serviceRow = db.prepare('SELECT * FROM services WHERE id = ?').get(serviceId) as
		Record<string, unknown> | undefined;
	if (!serviceRow) return null;
	const items = db
		.prepare('SELECT * FROM service_items WHERE service_id = ? ORDER BY sequence_order')
		.all(serviceId) as ServiceItem[];
	return mapService(serviceRow, items);
}

function mediaPathFromItem(item: ServiceItem): string | null {
	const data = parseCustomData(item.custom_data);
	return typeof data?.filePath === 'string' ? data.filePath : null;
}

function slideBodiesFromItem(item: ServiceItem): string[] {
	const data = parseCustomData(item.custom_data);
	if (!Array.isArray(data?.slides)) return [];
	return data.slides
		.map((slide) => {
			if (!slide || typeof slide !== 'object') return '';
			const body = (slide as { body?: unknown }).body;
			return typeof body === 'string' ? body : '';
		})
		.filter(Boolean);
}

function serviceSlideBackgroundsFromItem(item: ServiceItem) {
	const data = parseCustomData(item.custom_data);
	if (!Array.isArray(data?.slides)) return [];
	return data.slides
		.map((slide, index) => {
			if (!slide || typeof slide !== 'object') return null;
			const theme = (slide as { theme?: unknown }).theme;
			if (!theme || typeof theme !== 'object') return null;
			const filePath = (theme as { background_image_path?: unknown }).background_image_path;
			if (typeof filePath !== 'string' || !filePath.trim()) return null;
			return {
				index,
				filePath,
				title:
					typeof (slide as { title?: unknown }).title === 'string'
						? String((slide as { title?: unknown }).title)
						: null
			};
		})
		.filter((entry): entry is { index: number; filePath: string; title: string | null } =>
			Boolean(entry)
		);
}

function buildPreflight(serviceId?: string | null): PreflightReport {
	const db = rawDb();
	const counts = getCounts();
	const state = outputState.getState();
	const checks: PreflightCheck[] = [];
	const service = serviceId ? getService(serviceId) : null;

	checks.push({
		id: 'output-window',
		label: 'Output window',
		status: state.liveWindowOpen ? 'pass' : 'fail',
		message: state.liveWindowOpen ? 'Output window is open.' : 'Output window is closed.',
		actionLabel: 'Open output',
		actionHref: '/runner'
	});

	let displayStatus: PreflightStatus = state.targetDisplayId !== null ? 'pass' : 'warn';
	let displayMessage = state.targetDisplayLabel
		? `Targeting ${state.targetDisplayLabel}.`
		: 'No projector/display has been selected.';
	if (state.displayDisconnected) {
		displayStatus = 'fail';
		displayMessage =
			'An output display disconnected. Reconnect it or select and move output to a connected display in Output Setup.';
	} else if (
		state.liveWindowOpen &&
		state.targetDisplayId !== null &&
		state.actualDisplayId !== null &&
		state.targetDisplayId !== state.actualDisplayId
	) {
		displayStatus = 'warn';
		displayMessage = `The output window is on ${state.actualDisplayLabel ?? 'another display'}. Move it to the selected display in Output Setup.`;
	}
	checks.push({
		id: 'target-display',
		label: 'Target display',
		status: displayStatus,
		message: displayMessage,
		actionLabel: 'Output setup',
		actionHref: '/output/setup'
	});

	const displays = screen.getAllDisplays();
	checks.push({
		id: 'external-display',
		label: 'External display',
		status: displays.length > 1 ? 'pass' : 'warn',
		message:
			displays.length > 1
				? `${displays.length - 1} external display${displays.length === 2 ? '' : 's'} detected.`
				: 'No external display is currently detected.',
		actionLabel: 'Output setup',
		actionHref: '/output/setup'
	});

	checks.push({
		id: 'service',
		label: 'Current service',
		status: service ? 'pass' : 'fail',
		message: service ? `${service.name} is loaded for checking.` : 'No service is loaded.',
		actionLabel: 'Open service',
		actionHref: '/'
	});

	checks.push({
		id: 'service-items',
		label: 'Service content',
		status: service && service.items.length > 0 ? 'pass' : 'fail',
		message:
			service && service.items.length > 0
				? `${service.items.length} service item${service.items.length === 1 ? '' : 's'} ready.`
				: 'The service has no songs, Bible passages, slides, or media.',
		actionLabel: 'Runner',
		actionHref: '/runner'
	});

	const contentIssues = service?.items.filter((item) => {
		const title = item.snapshot_title?.trim();
		if (!title) return true;
		if (['image', 'video', 'audio'].includes(item.item_type) && !mediaPathFromItem(item))
			return true;
		if (['bible', 'slide_group'].includes(item.item_type)) {
			const data = parseCustomData(item.custom_data);
			return !Array.isArray(data?.slides) || data.slides.length === 0;
		}
		return false;
	});
	checks.push({
		id: 'content-integrity',
		label: 'Content integrity',
		status: contentIssues && contentIssues.length > 0 ? 'fail' : 'pass',
		message:
			contentIssues && contentIssues.length > 0
				? `${contentIssues.length} service item${contentIssues.length === 1 ? '' : 's'} need a title, slides, or media path.`
				: 'Service items have titles and usable slide/media data.',
		actionLabel: 'Runner',
		actionHref: '/runner'
	});

	const denseSlides =
		service?.items.flatMap((item) =>
			slideBodiesFromItem(item).filter(
				(body) => body.length > 520 || body.split(/\r?\n/).length > 8
			)
		) ?? [];
	checks.push({
		id: 'slide-readability',
		label: 'Slide readability',
		status: denseSlides.length > 0 ? 'warn' : 'pass',
		message:
			denseSlides.length > 0
				? `${denseSlides.length} generated slide${denseSlides.length === 1 ? '' : 's'} may be too dense for projection.`
				: 'No obvious density issues in generated slides. Review text-fit warnings in the previews before presenting.',
		actionLabel: 'Runner',
		actionHref: '/runner'
	});

	checks.push({
		id: 'media-playback',
		label: 'Live media playback',
		status: state.mediaPlayback?.error ? 'fail' : 'pass',
		message: state.mediaPlayback?.error ?? 'No live media playback error is currently reported.',
		actionLabel: 'Runner',
		actionHref: '/runner'
	});

	checks.push({
		id: 'bibles',
		label: 'Bible translations',
		status: counts.bibles > 0 ? 'pass' : 'warn',
		message:
			counts.bibles > 0
				? `${counts.bibles} Bible translation${counts.bibles === 1 ? '' : 's'} imported.`
				: 'No Bible translation is imported.',
		actionLabel: 'Bible',
		actionHref: '/bible'
	});

	const missingMedia: PreflightReport['missingMedia'] = [];
	const missingBackgrounds: PreflightReport['missingBackgrounds'] = [];
	const mediaRows = db.prepare('SELECT * FROM media_items ORDER BY name').all() as MediaItem[];
	for (const media of mediaRows) {
		if (!fs.existsSync(media.file_path)) {
			missingMedia.push({
				mediaId: media.id,
				serviceItemId: null,
				name: media.name,
				filePath: media.file_path,
				source: 'library'
			});
		}
	}
	for (const item of service?.items ?? []) {
		if (!['image', 'video', 'audio'].includes(item.item_type)) continue;
		const filePath = mediaPathFromItem(item);
		if (filePath && !fs.existsSync(filePath)) {
			const data = parseCustomData(item.custom_data);
			missingMedia.push({
				mediaId: typeof data?.mediaId === 'string' ? data.mediaId : null,
				serviceItemId: item.id,
				name: item.snapshot_title ?? 'Service media',
				filePath,
				source: 'service'
			});
		}
	}

	const slideRows = db
		.prepare(
			`SELECT slides.*, slide_groups.name AS group_name
			 FROM slides
			 JOIN slide_groups ON slide_groups.id = slides.group_id
			 WHERE slides.background_image_path IS NOT NULL AND slides.background_image_path != ''
			 ORDER BY slide_groups.name, slides.sequence_order`
		)
		.all() as (SlideGroup['slides'][number] & { group_name: string })[];
	for (const slide of slideRows) {
		if (slide.background_image_path && !fs.existsSync(slide.background_image_path)) {
			missingBackgrounds.push({
				slideGroupId: slide.group_id,
				slideId: slide.id,
				serviceItemId: null,
				slideIndex: slide.sequence_order,
				name: `${slide.group_name} · Slide ${slide.sequence_order + 1}`,
				filePath: slide.background_image_path,
				source: 'library'
			});
		}
	}
	for (const item of service?.items ?? []) {
		if (item.item_type !== 'slide_group' && item.item_type !== 'bible') continue;
		for (const background of serviceSlideBackgroundsFromItem(item)) {
			if (!fs.existsSync(background.filePath)) {
				missingBackgrounds.push({
					slideGroupId: null,
					slideId: null,
					serviceItemId: item.id,
					slideIndex: background.index,
					name: `${item.snapshot_title ?? 'Service slides'} · ${background.title ?? `Slide ${background.index + 1}`}`,
					filePath: background.filePath,
					source: 'service'
				});
			}
		}
	}

	checks.push({
		id: 'media-files',
		label: 'Media files',
		status: missingMedia.length === 0 ? 'pass' : 'fail',
		message:
			missingMedia.length === 0
				? 'All linked media files were found.'
				: `${missingMedia.length} linked media file${missingMedia.length === 1 ? '' : 's'} missing.`,
		actionLabel: 'Relink media',
		actionHref: '/readiness'
	});

	checks.push({
		id: 'background-files',
		label: 'Slide backgrounds',
		status: missingBackgrounds.length === 0 ? 'pass' : 'fail',
		message:
			missingBackgrounds.length === 0
				? 'All slide background images were found.'
				: `${missingBackgrounds.length} slide background image${missingBackgrounds.length === 1 ? '' : 's'} missing.`,
		actionLabel: 'Relink backgrounds',
		actionHref: '/readiness'
	});

	return {
		serviceId: service?.id ?? null,
		serviceName: service?.name ?? null,
		generatedAt: Date.now(),
		overallStatus: maxStatus(checks),
		checks,
		missingMedia,
		missingBackgrounds,
		counts
	};
}

function buildDiagnostics(): DiagnosticsReport {
	return {
		appVersion: app.getVersion(),
		platform: process.platform,
		isPackaged: app.isPackaged,
		userDataPath: app.getPath('userData'),
		databasePath: getDatabasePath(),
		logPath: getLogPath(),
		outputState: outputState.getState(),
		counts: getCounts(),
		generatedAt: Date.now()
	};
}

function serializeDiagnostics(report: DiagnosticsReport): string {
	return [
		`PraiseDeck diagnostics`,
		`Generated: ${new Date(report.generatedAt).toISOString()}`,
		`Version: ${report.appVersion}`,
		`Platform: ${report.platform}`,
		`Packaged: ${report.isPackaged ? 'yes' : 'no'}`,
		`User data: ${report.userDataPath}`,
		`Database: ${report.databasePath}`,
		`Log: ${report.logPath}`,
		`Output window: ${report.outputState.liveWindowOpen ? 'open' : 'closed'}`,
		`Output mode: ${report.outputState.mode}`,
		`Target display: ${report.outputState.targetDisplayLabel ?? 'not selected'}`,
		`Actual display: ${report.outputState.actualDisplayLabel ?? 'none'}`,
		`Display disconnected: ${report.outputState.displayDisconnected ? 'yes' : 'no'}`,
		`Media playback error: ${report.outputState.mediaPlayback?.error ?? 'none'}`,
		`Services: ${report.counts.services}`,
		`Songs: ${report.counts.songs}`,
		`Media: ${report.counts.media}`,
		`Bibles: ${report.counts.bibles}`,
		`Slide groups: ${report.counts.slideGroups}`
	].join('\n');
}

function readTextImport(filePath: string): string {
	const file = fs.openSync(filePath, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK);
	try {
		const stat = fs.fstatSync(file);
		if (!stat.isFile() || stat.size > 16 * 1024 ** 2) {
			throw new Error('Choose an import file no larger than 16 MB.');
		}
		const buffer = Buffer.allocUnsafe(stat.size + 1);
		let length = 0;
		while (length < buffer.length) {
			const count = fs.readSync(file, buffer, length, buffer.length - length, null);
			if (count === 0) break;
			length += count;
		}
		if (length !== stat.size) throw new Error('The import file changed while it was being read.');
		return buffer.toString('utf8', 0, length);
	} finally {
		fs.closeSync(file);
	}
}

const SONG_SECTION_HEADER = /^\[(verse|chorus|bridge|tag|ending|section)(?=\s|\d|\])[^\]]*\]$/i;

function parseSongText(text: string) {
	const blocks: string[] = [];
	for (const part of text
		.replace(/\r\n?/g, '\n')
		.trim()
		.split(/\n(?:[^\S\n]*\n)+/)) {
		const firstLine = part.split('\n', 1)[0].trim();
		if (blocks.length && SONG_SECTION_HEADER.test(firstLine))
			blocks[blocks.length - 1] += `\n\n${part}`;
		else blocks.push(part);
	}
	return blocks.map((block) => {
		const lines = block.split('\n');
		const titleLine = SONG_SECTION_HEADER.test(lines[0].trim()) ? '' : lines.shift()!;
		const title = titleLine.replace(/^title:\s*/i, '').trim() || 'Imported song';
		const raw = lines.join('\n').trim();
		const sections: Pick<SongSection, 'section_type' | 'section_label' | 'lyrics'>[] = [];
		let sectionType: SongSection['section_type'] = 'verse';
		let sectionLabel: string | null = null;
		let lyrics: string[] = [];
		function addSection() {
			const body = lyrics.join('\n').trim();
			if (body)
				sections.push({ section_type: sectionType, section_label: sectionLabel, lyrics: body });
			lyrics = [];
		}
		for (const line of lines) {
			const label = line.trim();
			const header = SONG_SECTION_HEADER.exec(label);
			if (!header) {
				lyrics.push(line);
				continue;
			}
			addSection();
			const kind = header[1].toLowerCase();
			sectionType = kind === 'section' ? 'custom' : (kind as SongSection['section_type']);
			sectionLabel = label.slice(1, -1).trim();
		}
		addSection();
		return { title, raw, sections };
	});
}

function importSongsFromText(filePath: string): OperationResult {
	const songs = parseSongText(readTextImport(filePath));
	const db = rawDb();
	const now = Date.now();
	const insertSong = db.prepare(
		`INSERT INTO songs (id, title, raw_lyrics, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`
	);
	const insertSection = db.prepare(
		`INSERT INTO song_sections (id, song_id, section_type, section_label, sequence_order, lyrics) VALUES (?, ?, ?, ?, ?, ?)`
	);
	const insert = db.transaction(() => {
		let count = 0;
		for (const song of songs) {
			if (song.sections.length === 0) continue;
			const songId = crypto.randomUUID();
			insertSong.run(songId, song.title, song.raw, now, now);
			for (const [index, section] of song.sections.entries()) {
				insertSection.run(
					crypto.randomUUID(),
					songId,
					section.section_type,
					section.section_label,
					index,
					section.lyrics
				);
			}
			count++;
		}
		return count;
	});
	const count = insert();
	return {
		success: true,
		message: `Imported ${count} song${count === 1 ? '' : 's'}.`
	};
}

type DemoSongSpec = {
	title: string;
	author: string;
	key: string;
	tempo: string;
	sections: {
		section_type: SongSection['section_type'];
		section_label: string;
		lyrics: string;
	}[];
};

type DemoSlideInput = {
	title: string;
	body: string;
	backgroundImagePath?: string;
	textAlign?: 'left' | 'center' | 'right';
	fontSize?: string;
};

const DEMO_SERVICE_NAME = 'Demo Service - Classic Hymns';
const DEMO_CONTENT_NOTE = 'Demo service hymn. Public domain text.';
const DEMO_IMAGE_NAME = 'demo-stained-glass-cross.svg';

const DEMO_SONGS: DemoSongSpec[] = [
	{
		title: 'Amazing Grace',
		author: 'John Newton',
		key: 'G',
		tempo: 'Reflective, 76 BPM',
		sections: [
			{
				section_type: 'verse',
				section_label: 'Verse 1',
				lyrics: `Amazing grace! how sweet the sound
That saved a wretch like me!
I once was lost, but now am found;
Was blind, but now I see.`
			},
			{
				section_type: 'verse',
				section_label: 'Verse 2',
				lyrics: `'Twas grace that taught my heart to fear,
And grace my fears relieved;
How precious did that grace appear
The hour I first believed!`
			},
			{
				section_type: 'verse',
				section_label: 'Verse 3',
				lyrics: `Through many dangers, toils, and snares,
I have already come;
'Tis grace hath brought me safe thus far,
And grace will lead me home.`
			},
			{
				section_type: 'ending',
				section_label: 'Ending',
				lyrics: `When we've been there ten thousand years,
Bright shining as the sun,
We've no less days to sing God's praise
Than when we'd first begun.`
			}
		]
	},
	{
		title: 'Holy, Holy, Holy',
		author: 'Reginald Heber',
		key: 'D',
		tempo: 'Majestic, 72 BPM',
		sections: [
			{
				section_type: 'verse',
				section_label: 'Verse 1',
				lyrics: `Holy, holy, holy! Lord God Almighty!
Early in the morning our song shall rise to Thee;
Holy, holy, holy! Merciful and mighty!
God in three Persons, blessed Trinity!`
			},
			{
				section_type: 'verse',
				section_label: 'Verse 2',
				lyrics: `Holy, holy, holy! all the saints adore Thee,
Casting down their golden crowns around the glassy sea;
Cherubim and seraphim falling down before Thee,
Which wert, and art, and evermore shalt be.`
			},
			{
				section_type: 'verse',
				section_label: 'Verse 3',
				lyrics: `Holy, holy, holy! though the darkness hide Thee,
Though the eye of sinful man Thy glory may not see,
Only Thou art holy; there is none beside Thee,
Perfect in power, in love, and purity.`
			},
			{
				section_type: 'verse',
				section_label: 'Verse 4',
				lyrics: `Holy, holy, holy! Lord God Almighty!
All Thy works shall praise Thy Name, in earth, and sky, and sea;
Holy, holy, holy! Merciful and mighty!
God in three Persons, blessed Trinity!`
			}
		]
	},
	{
		title: 'Doxology',
		author: 'Thomas Ken',
		key: 'G',
		tempo: 'Steady, 80 BPM',
		sections: [
			{
				section_type: 'ending',
				section_label: 'Doxology',
				lyrics: `Praise God, from whom all blessings flow;
Praise Him, all creatures here below;
Praise Him above, ye heavenly host;
Praise Father, Son, and Holy Ghost. Amen.`
			}
		]
	}
];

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
    <filter id="soft" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="18"/>
    </filter>
  </defs>
  <rect width="1600" height="900" fill="url(#sky)"/>
  <rect width="1600" height="900" fill="url(#glow)"/>
  <g opacity="0.5">
    <path d="M0 640 C220 565 385 590 570 530 C790 460 1040 490 1600 390 L1600 900 L0 900 Z" fill="#08131d"/>
    <path d="M0 730 C300 650 520 685 735 628 C970 565 1195 610 1600 520 L1600 900 L0 900 Z" fill="#050b12"/>
  </g>
  <g stroke="#f8e8b0" stroke-opacity="0.34" stroke-width="4">
    <path d="M90 0 L415 900"/>
    <path d="M385 0 L615 900"/>
    <path d="M675 0 L755 900"/>
    <path d="M950 0 L850 900"/>
    <path d="M1225 0 L1045 900"/>
    <path d="M1510 0 L1245 900"/>
    <path d="M0 185 H1600"/>
    <path d="M0 388 H1600"/>
    <path d="M0 618 H1600"/>
  </g>
  <g filter="url(#soft)" opacity="0.7">
    <rect x="742" y="160" width="116" height="560" rx="30" fill="#fff2bb"/>
    <rect x="548" y="300" width="504" height="112" rx="30" fill="#fff2bb"/>
  </g>
  <g>
    <rect x="750" y="150" width="100" height="590" rx="18" fill="#f8f0d2"/>
    <rect x="525" y="300" width="550" height="105" rx="18" fill="#f8f0d2"/>
    <rect x="770" y="170" width="60" height="550" rx="12" fill="#8f6c31" opacity="0.35"/>
    <rect x="545" y="320" width="510" height="65" rx="12" fill="#8f6c31" opacity="0.25"/>
  </g>
  <g opacity="0.82" fill="#f4d28f">
    <circle cx="205" cy="190" r="9"/>
    <circle cx="1310" cy="210" r="7"/>
    <circle cx="1430" cy="560" r="8"/>
    <circle cx="325" cy="670" r="7"/>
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

function createDemoTheme(
	name: string,
	backgroundImagePath?: string,
	overrides: Partial<NonNullable<Slide['theme']>> = {}
): NonNullable<Slide['theme']> {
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

function makeDemoTextSlide(input: DemoSlideInput): Slide {
	return {
		type: 'text',
		title: input.title,
		body: [input.title, input.body].filter(Boolean).join('\n\n'),
		theme: createDemoTheme(input.title, input.backgroundImagePath, {
			font_size: input.fontSize ?? '3rem',
			text_align: input.textAlign ?? 'center'
		})
	};
}

function makeDemoBibleSlide(reference: string, body: string): Slide {
	return {
		type: 'bible',
		title: reference,
		body,
		reference,
		translation: 'KJV',
		theme: createDemoTheme(`Bible ${reference}`, undefined, {
			type: 'bible',
			background_color: '#101820',
			text_color: '#fffaf0',
			font_family: 'Georgia, Cambria, "DejaVu Serif", "Times New Roman", serif',
			font_size: '2.65rem',
			padding: '78px 96px'
		})
	};
}

function insertDemoSong(db: ReturnType<typeof rawDb>, spec: DemoSongSpec, now: number): string {
	const existing = db
		.prepare('SELECT id FROM songs WHERE title = ? AND notes = ? LIMIT 1')
		.get(spec.title, DEMO_CONTENT_NOTE) as { id: string } | undefined;
	if (existing) return existing.id;

	const songId = crypto.randomUUID();
	const rawLyrics = spec.sections
		.map((section) => `[${section.section_label}]\n${section.lyrics}`)
		.join('\n\n');
	db.prepare(
		`INSERT INTO songs
		 (id, title, alternate_title, author, copyright, ccli_number, key, tempo, notes, raw_lyrics, created_at, updated_at, last_used_at)
		 VALUES (?, ?, NULL, ?, 'Public domain', NULL, ?, ?, ?, ?, ?, ?, NULL)`
	).run(
		songId,
		spec.title,
		spec.author,
		spec.key,
		spec.tempo,
		DEMO_CONTENT_NOTE,
		rawLyrics,
		now,
		now
	);
	for (const [index, section] of spec.sections.entries()) {
		db.prepare(
			`INSERT INTO song_sections (id, song_id, section_type, section_label, sequence_order, lyrics)
			 VALUES (?, ?, ?, ?, ?, ?)`
		).run(
			crypto.randomUUID(),
			songId,
			section.section_type,
			section.section_label,
			index,
			section.lyrics
		);
	}
	return songId;
}

function insertDemoMedia(db: ReturnType<typeof rawDb>, imagePath: string, now: number): string {
	const stat = fs.statSync(imagePath);
	const existing = db
		.prepare('SELECT id FROM media_items WHERE name = ? AND file_path = ? LIMIT 1')
		.get(DEMO_IMAGE_NAME, imagePath) as { id: string } | undefined;
	if (existing) {
		db.prepare(
			`UPDATE media_items
			 SET file_size = ?, last_verified_at = ?
			 WHERE id = ?`
		).run(stat.size, now, existing.id);
		return existing.id;
	}

	const mediaId = crypto.randomUUID();
	db.prepare(
		`INSERT INTO media_items
		 (id, name, file_path, media_type, subtitle_path, subtitle_source_path, subtitle_offset_ms, subtitle_position, mime_type, width, height, duration, file_size, file_hash, last_verified_at, created_at)
		 VALUES (?, ?, ?, 'image', NULL, NULL, 0, 'bottom', 'image/svg+xml', 1600, 900, NULL, ?, NULL, ?, ?)`
	).run(mediaId, DEMO_IMAGE_NAME, imagePath, stat.size, now, now);
	return mediaId;
}

function insertDemoSlideGroup(
	db: ReturnType<typeof rawDb>,
	name: string,
	slides: DemoSlideInput[],
	now: number
): { groupId: string; generatedSlides: Slide[] } {
	const groupId = crypto.randomUUID();
	db.prepare(
		`INSERT INTO slide_groups (id, name, created_at, updated_at)
		 VALUES (?, ?, ?, ?)`
	).run(groupId, name, now, now);

	const generatedSlides = slides.map(makeDemoTextSlide);
	for (const [index, slide] of slides.entries()) {
		db.prepare(
			`INSERT INTO slides
			 (id, group_id, sequence_order, layout, title, body, background_color, background_image_path, background_fit, background_position, background_overlay_opacity, text_color, font_family, font_size, text_align, padding, theme_id)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`
		).run(
			crypto.randomUUID(),
			groupId,
			index,
			index === 0 ? 'title' : 'body',
			slide.title,
			slide.body,
			'#111827',
			slide.backgroundImagePath ?? null,
			'cover',
			'center',
			slide.backgroundImagePath ? 56 : 0,
			'#fff7ed',
			'Inter, Segoe UI, system-ui, sans-serif',
			slide.fontSize ?? '3rem',
			slide.textAlign ?? 'center',
			'72px 88px'
		);
	}

	return { groupId, generatedSlides };
}

function insertDemoServiceItem(
	db: ReturnType<typeof rawDb>,
	serviceId: string,
	sequenceOrder: number,
	item: {
		itemType: ServiceItem['item_type'];
		snapshotTitle: string;
		librarySongId?: string | null;
		snapshotData?: string | null;
		customData?: string | null;
	},
	now: number
) {
	db.prepare(
		`INSERT INTO service_items
		 (id, service_id, sequence_order, item_type, library_song_id, snapshot_title, snapshot_data, custom_data, theme_id, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`
	).run(
		crypto.randomUUID(),
		serviceId,
		sequenceOrder,
		item.itemType,
		item.librarySongId ?? null,
		item.snapshotTitle,
		item.snapshotData ?? null,
		item.customData ?? null,
		now
	);
}

function createDemoService(): OperationResult {
	const db = rawDb();
	const existing = db
		.prepare(
			`SELECT id FROM services
			 WHERE name = ? AND is_archived = 0
			 ORDER BY updated_at DESC
			 LIMIT 1`
		)
		.get(DEMO_SERVICE_NAME) as { id: string } | undefined;
	if (existing) {
		return {
			success: true,
			message: `${DEMO_SERVICE_NAME} is already available.`,
			serviceId: existing.id
		};
	}

	const now = Date.now();
	const imagePath = ensureDemoImagePath();
	const serviceId = crypto.randomUUID();
	const songIds = new Map<string, string>();
	const imageMediaId = insertDemoMedia(db, imagePath, now);

	const insert = db.transaction(() => {
		for (const song of DEMO_SONGS) {
			songIds.set(song.title, insertDemoSong(db, song, now));
		}

		const welcome = insertDemoSlideGroup(
			db,
			'Demo Welcome Slides',
			[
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
			],
			now
		);
		const sermon = insertDemoSlideGroup(
			db,
			'Demo Sermon Notes',
			[
				{
					title: 'Sermon',
					body: 'Grace That Leads Us Home',
					backgroundImagePath: imagePath
				},
				{
					title: 'Today in the Word',
					body: 'Grace finds us\nGrace teaches us\nGrace leads us home',
					textAlign: 'left',
					fontSize: '2.6rem'
				},
				{
					title: 'Response Prayer',
					body: 'Lord, teach our hearts to trust Your grace and walk in Your peace.',
					backgroundImagePath: imagePath,
					fontSize: '2.55rem'
				}
			],
			now
		);

		db.prepare(
			`INSERT INTO services (id, name, date, is_template, is_archived, created_at, updated_at)
			 VALUES (?, ?, ?, 0, 0, ?, ?)`
		).run(serviceId, DEMO_SERVICE_NAME, new Date().toISOString().slice(0, 10), now, now);

		const psalmSlide = makeDemoBibleSlide(
			'Psalm 100:1-2',
			'1 Make a joyful noise unto the LORD, all ye lands.\n2 Serve the LORD with gladness: come before his presence with singing.'
		);
		const gospelSlide = makeDemoBibleSlide(
			'John 3:16-17',
			'16 For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.\n17 For God sent not his Son into the world to condemn the world; but that the world through him might be saved.'
		);
		const blessingSlide = makeDemoBibleSlide(
			'Numbers 6:24-26',
			'24 The LORD bless thee, and keep thee:\n25 The LORD make his face shine upon thee, and be gracious unto thee:\n26 The LORD lift up his countenance upon thee, and give thee peace.'
		);

		const amazingGraceId = songIds.get('Amazing Grace');
		const holyHolyHolyId = songIds.get('Holy, Holy, Holy');
		const doxologyId = songIds.get('Doxology');
		if (!amazingGraceId || !holyHolyHolyId || !doxologyId) {
			throw new Error('Demo songs could not be prepared.');
		}

		insertDemoServiceItem(
			db,
			serviceId,
			0,
			{
				itemType: 'slide_group',
				snapshotTitle: 'Welcome and Call to Worship',
				customData: JSON.stringify({
					slideGroupId: welcome.groupId,
					slides: welcome.generatedSlides
				})
			},
			now
		);
		insertDemoServiceItem(
			db,
			serviceId,
			1,
			{
				itemType: 'bible',
				snapshotTitle: 'Psalm 100:1-2',
				customData: JSON.stringify({
					reference: 'Psalm 100:1-2',
					translation: 'KJV',
					slides: [psalmSlide]
				})
			},
			now
		);
		insertDemoServiceItem(
			db,
			serviceId,
			2,
			{
				itemType: 'song',
				librarySongId: amazingGraceId,
				snapshotTitle: 'Amazing Grace',
				snapshotData: JSON.stringify({ title: 'Amazing Grace' })
			},
			now
		);
		insertDemoServiceItem(
			db,
			serviceId,
			3,
			{
				itemType: 'song',
				librarySongId: holyHolyHolyId,
				snapshotTitle: 'Holy, Holy, Holy',
				snapshotData: JSON.stringify({ title: 'Holy, Holy, Holy' })
			},
			now
		);
		insertDemoServiceItem(
			db,
			serviceId,
			4,
			{
				itemType: 'bible',
				snapshotTitle: 'John 3:16-17',
				customData: JSON.stringify({
					reference: 'John 3:16-17',
					translation: 'KJV',
					slides: [gospelSlide]
				})
			},
			now
		);
		insertDemoServiceItem(
			db,
			serviceId,
			5,
			{
				itemType: 'image',
				snapshotTitle: 'Reflection Image',
				customData: JSON.stringify({ filePath: imagePath, mediaId: imageMediaId })
			},
			now
		);
		insertDemoServiceItem(
			db,
			serviceId,
			6,
			{
				itemType: 'slide_group',
				snapshotTitle: 'Sermon Notes and Response',
				customData: JSON.stringify({ slideGroupId: sermon.groupId, slides: sermon.generatedSlides })
			},
			now
		);
		insertDemoServiceItem(
			db,
			serviceId,
			7,
			{
				itemType: 'song',
				librarySongId: doxologyId,
				snapshotTitle: 'Doxology',
				snapshotData: JSON.stringify({ title: 'Doxology' })
			},
			now
		);
		insertDemoServiceItem(
			db,
			serviceId,
			8,
			{
				itemType: 'bible',
				snapshotTitle: 'Numbers 6:24-26',
				customData: JSON.stringify({
					reference: 'Numbers 6:24-26',
					translation: 'KJV',
					slides: [blessingSlide]
				})
			},
			now
		);
	});
	insert();

	return {
		success: true,
		message: `${DEMO_SERVICE_NAME} created.`,
		serviceId
	};
}

function exportServiceBundle(serviceId: string): ServiceBundle {
	const db = rawDb();
	const service = getService(serviceId);
	if (!service) throw new Error('Select a service to export first.');
	const songIds = Array.from(
		new Set(
			service.items.map((item) => item.library_song_id).filter((id): id is string => Boolean(id))
		)
	);
	const mediaIds = Array.from(
		new Set(
			service.items
				.map((item) => parseCustomData(item.custom_data)?.mediaId)
				.filter((id): id is string => typeof id === 'string')
		)
	);
	const slideGroupIds = Array.from(
		new Set(
			service.items
				.map((item) => parseCustomData(item.custom_data)?.slideGroupId)
				.filter((id): id is string => typeof id === 'string')
		)
	);
	const bibleIds = Array.from(
		new Set(
			service.items
				.map((item) => parseCustomData(item.custom_data)?.bibleId)
				.filter((id): id is string => typeof id === 'string')
		)
	);
	const songs = songIds.length
		? (db
				.prepare(`SELECT * FROM songs WHERE id IN (${songIds.map(() => '?').join(',')})`)
				.all(...songIds) as Song[])
		: [];
	const sections = songIds.length
		? (db
				.prepare(
					`SELECT * FROM song_sections WHERE song_id IN (${songIds.map(() => '?').join(',')})`
				)
				.all(...songIds) as SongSection[])
		: [];
	for (const song of songs) {
		song.sections = sections.filter((section) => section.song_id === song.id);
	}
	const media = mediaIds.length
		? (db
				.prepare(`SELECT * FROM media_items WHERE id IN (${mediaIds.map(() => '?').join(',')})`)
				.all(...mediaIds) as MediaItem[])
		: [];
	const slideGroups = slideGroupIds.length
		? (db
				.prepare(
					`SELECT * FROM slide_groups WHERE id IN (${slideGroupIds.map(() => '?').join(',')})`
				)
				.all(...slideGroupIds) as SlideGroup[])
		: [];
	const slideRows = slideGroupIds.length
		? db
				.prepare(
					`SELECT * FROM slides WHERE group_id IN (${slideGroupIds.map(() => '?').join(',')})`
				)
				.all(...slideGroupIds)
		: [];
	for (const group of slideGroups) {
		group.slides = slideRows
			.filter((slide) => (slide as { group_id: string }).group_id === group.id)
			.sort(
				(a, b) =>
					(a as { sequence_order: number }).sequence_order -
					(b as { sequence_order: number }).sequence_order
			) as SlideGroup['slides'];
	}
	const bibles = bibleIds.length
		? (db
				.prepare(`SELECT * FROM bibles WHERE id IN (${bibleIds.map(() => '?').join(',')})`)
				.all(...bibleIds) as ServiceBundle['bibles'])
		: [];
	return {
		version: 1,
		exportedAt: Date.now(),
		service,
		songs,
		media,
		bibles,
		slideGroups
	};
}

async function importServiceBundle(filePath: string): Promise<OperationResult> {
	rawDb();
	return runDatabaseWorker('data-worker.cjs', {
		action: 'import',
		databasePath: getDatabasePath(),
		filePath,
		assetRoot: path.join(app.getPath('userData'), 'imported-assets')
	});
}

function slideGroupsWithSlides(groups: SlideGroup[]): SlideGroup[] {
	const db = rawDb();
	if (groups.length === 0) return [];
	const groupIds = groups.map((group) => group.id);
	const slideRows = db
		.prepare(`SELECT * FROM slides WHERE group_id IN (${groupIds.map(() => '?').join(',')})`)
		.all(...groupIds);
	return groups.map((group) => ({
		...group,
		slides: slideRows
			.filter((slide) => (slide as { group_id: string }).group_id === group.id)
			.sort(
				(a, b) =>
					(a as { sequence_order: number }).sequence_order -
					(b as { sequence_order: number }).sequence_order
			) as SlideGroup['slides']
	}));
}

function exportDesignAssetsBundle(): DesignAssetsBundle {
	const db = rawDb();
	const themes = db.prepare('SELECT * FROM themes ORDER BY name').all() as Theme[];
	const groups = db
		.prepare('SELECT * FROM slide_groups ORDER BY updated_at DESC')
		.all() as SlideGroup[];
	return {
		version: 1,
		exportedAt: Date.now(),
		themes,
		slideGroups: slideGroupsWithSlides(groups)
	};
}

function parseDesignAssetsBundle(filePath: string) {
	const bundle = JSON.parse(readTextImport(filePath)) as Partial<DesignAssetsBundle> | null;
	if (
		bundle?.version !== 1 ||
		!Array.isArray(bundle.themes) ||
		!Array.isArray(bundle.slideGroups)
	) {
		throw new Error('That file is not a supported design assets bundle.');
	}
	return {
		themes: bundle.themes.map((theme) => ({
			...validatedTheme(theme),
			id: optionalString(theme.id, 'Theme id', 128)
		})),
		slideGroups: bundle.slideGroups.map((group) => {
			const validated = validatedSlideGroupData(group);
			return {
				name: validated.name,
				slides: validated.slides.map((slide, index) => {
					const source = group.slides[index];
					return {
						...slide,
						sequence_order: optionalInteger(source.sequence_order, 'Slide order') ?? index,
						layout:
							optionalString(source.layout, 'Slide layout', 80) || (slide.title ? 'title' : 'body'),
						theme_id: optionalString(source.theme_id, 'Slide theme id', 128)
					};
				})
			};
		})
	};
}

function importDesignAssetsBundle(filePath: string): OperationResult {
	const bundle = parseDesignAssetsBundle(filePath);
	const db = rawDb();
	const now = Date.now();
	const themeIdMap = new Map<string, string>();
	const insert = db.transaction(() => {
		const clearDefault = db.prepare(
			'UPDATE themes SET is_default = 0 WHERE type = ? AND is_default = 1'
		);
		for (const theme of bundle.themes) {
			const newThemeId = crypto.randomUUID();
			const type = theme.type ?? 'default';
			if (theme.is_default === 1) clearDefault.run(type);
			if (theme.id) themeIdMap.set(theme.id, newThemeId);
			db.prepare(
				`INSERT INTO themes
				 (id, name, type, background_color, background_image_path, background_fit, background_position, background_overlay_opacity, text_color, font_family, font_size, text_align, padding, is_default, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
			).run(
				newThemeId,
				`${theme.name} (imported)`,
				type,
				theme.background_color ?? null,
				theme.background_image_path ?? null,
				theme.background_fit ?? null,
				theme.background_position ?? null,
				theme.background_overlay_opacity ?? null,
				theme.text_color ?? null,
				theme.font_family ?? null,
				theme.font_size ?? null,
				theme.text_align ?? null,
				theme.padding ?? null,
				theme.is_default === 1 ? 1 : 0,
				now
			);
		}

		for (const group of bundle.slideGroups) {
			const newGroupId = crypto.randomUUID();
			db.prepare(
				`INSERT INTO slide_groups (id, name, created_at, updated_at)
				 VALUES (?, ?, ?, ?)`
			).run(newGroupId, `${group.name} (imported)`, now, now);
			for (const slide of group.slides) {
				db.prepare(
					`INSERT INTO slides
					 (id, group_id, sequence_order, layout, title, body, background_color, background_image_path, background_fit, background_position, background_overlay_opacity, text_color, font_family, font_size, text_align, padding, theme_id)
					 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
				).run(
					crypto.randomUUID(),
					newGroupId,
					slide.sequence_order,
					slide.layout,
					slide.title,
					slide.body,
					slide.background_color,
					slide.background_image_path,
					slide.background_fit ?? 'cover',
					slide.background_position ?? 'center',
					slide.background_overlay_opacity ?? 42,
					slide.text_color,
					slide.font_family,
					slide.font_size,
					slide.text_align,
					slide.padding,
					slide.theme_id ? (themeIdMap.get(slide.theme_id) ?? null) : null
				);
			}
		}
	});
	insert();
	return {
		success: true,
		message: `Imported ${bundle.themes.length} style preset${
			bundle.themes.length === 1 ? '' : 's'
		} and ${bundle.slideGroups.length} slide group${bundle.slideGroups.length === 1 ? '' : 's'}.`
	};
}

export function registerOperationHandlers() {
	ipcMain.handle('ops:preflight', (event, serviceId?: string | null): PreflightReport => {
		assertOperatorSender(event);
		return buildPreflight(serviceId ? requiredId(serviceId, 'serviceId') : null);
	});

	ipcMain.handle('ops:diagnostics', (event): DiagnosticsReport => {
		assertOperatorSender(event);
		return buildDiagnostics();
	});

	ipcMain.handle('ops:copyDiagnostics', (event): OperationResult => {
		assertOperatorSender(event);
		const report = buildDiagnostics();
		clipboard.writeText(serializeDiagnostics(report));
		return { success: true, message: 'Diagnostics copied to clipboard.' };
	});

	ipcMain.handle('ops:backupDatabase', async (event): Promise<OperationResult> => {
		assertOperatorSender(event);
		const result = await dialog.showSaveDialog({
			title: 'Back up PraiseDeck data',
			defaultPath: path.join(
				app.getPath('documents'),
				`praisedeck-backup-${new Date().toISOString().slice(0, 10)}.db`
			),
			filters: [{ name: 'SQLite Database', extensions: ['db'] }]
		});
		if (result.canceled || !result.filePath) {
			return { success: false, message: 'Backup canceled.' };
		}
		await withDatabaseJob(() => backupDatabaseFile(rawDb(), result.filePath!));
		return { success: true, message: 'Database backup created.', path: result.filePath };
	});

	ipcMain.handle('ops:backupLibrary', async (event): Promise<OperationResult> => {
		assertOperatorSender(event);
		const result = await dialog.showSaveDialog({
			title: 'Back up church library and media',
			defaultPath: path.join(
				app.getPath('documents'),
				`praisedeck-backup-${new Date().toISOString().slice(0, 10)}.praisedeck-backup`
			),
			filters: [{ name: 'PraiseDeck Church Backup', extensions: ['praisedeck-backup'] }]
		});
		if (result.canceled || !result.filePath) return { success: false, message: 'Backup canceled.' };
		rawDb();
		const count = await runDatabaseWorker<number>('data-worker.cjs', {
			action: 'backup',
			databasePath: getDatabasePath(),
			destination: result.filePath
		});
		return {
			success: true,
			message: `Church backup created with ${count} media and subtitle files.`,
			path: result.filePath
		};
	});

	ipcMain.handle('ops:restoreDatabase', async (event): Promise<OperationResult> => {
		assertOperatorSender(event);
		if (isDatabaseJobRunning())
			throw new Error('Wait for the import or backup to finish before restoring a backup.');
		const result = await dialog.showOpenDialog({
			title: 'Restore PraiseDeck data',
			properties: ['openFile'],
			filters: [{ name: 'PraiseDeck Backup', extensions: ['praisedeck-backup', 'db'] }]
		});
		const filePath = result.filePaths[0];
		if (result.canceled || !filePath) {
			return { success: false, message: 'Restore canceled.' };
		}
		const safetyBackupPath = path.join(
			app.getPath('documents'),
			`praisedeck-before-restore-${new Date().toISOString().replace(/[:.]/g, '-')}.db`
		);
		const target = await withDatabaseJob(async () => {
			let prepared: Awaited<ReturnType<typeof prepareLibraryRestore>> | undefined;
			try {
				if (path.extname(filePath).toLowerCase() === '.praisedeck-backup') {
					rawDb();
					prepared = await startDatabaseWorker('data-worker.cjs', {
						action: 'prepare-restore',
						filePath,
						assetRoot: path.join(app.getPath('userData'), 'restored-assets')
					});
				}
				return await restoreDatabaseFile(prepared?.databasePath ?? filePath, safetyBackupPath);
			} catch (error) {
				if (prepared) await fs.promises.rm(prepared.directory, { recursive: true, force: true });
				throw error;
			}
		});
		return {
			success: true,
			message: `Database restored. Safety backup created at ${safetyBackupPath}. Restart the app before using the restored data.`,
			path: target
		};
	});

	ipcMain.handle(
		'ops:exportService',
		async (event, serviceId: string): Promise<OperationResult> => {
			assertOperatorSender(event);
			const bundle = exportServiceBundle(requiredId(serviceId, 'serviceId'));
			const filename =
				bundle.service.name
					.replace(/[\\/:*?"<>|\p{Cc}]/gu, '')
					.trim()
					.replace(/\.+$/u, '') || 'service';
			const result = await dialog.showSaveDialog({
				title: 'Export service bundle',
				defaultPath: path.join(app.getPath('documents'), `${filename}.praisedeck-service`),
				filters: [{ name: 'PraiseDeck Service Bundle', extensions: ['praisedeck-service'] }]
			});
			if (result.canceled || !result.filePath) {
				return { success: false, message: 'Export canceled.' };
			}
			await writeServiceBundleArchive(result.filePath, bundle);
			return { success: true, message: 'Service bundle exported.', path: result.filePath };
		}
	);

	ipcMain.handle('ops:importService', async (event): Promise<OperationResult> => {
		assertOperatorSender(event);
		const result = await dialog.showOpenDialog({
			title: 'Import service bundle',
			properties: ['openFile'],
			filters: [{ name: 'PraiseDeck Service Bundle', extensions: ['praisedeck-service', 'json'] }]
		});
		if (result.canceled || !result.filePaths[0]) {
			return { success: false, message: 'Import canceled.' };
		}
		return await importServiceBundle(result.filePaths[0]);
	});

	ipcMain.handle('ops:exportDesignAssets', async (event): Promise<OperationResult> => {
		assertOperatorSender(event);
		const bundle = exportDesignAssetsBundle();
		const result = await dialog.showSaveDialog({
			title: 'Export slide design assets',
			defaultPath: path.join(
				app.getPath('documents'),
				`praisedeck-design-assets-${new Date().toISOString().slice(0, 10)}.json`
			),
			filters: [{ name: 'PraiseDeck Design Assets', extensions: ['json'] }]
		});
		if (result.canceled || !result.filePath) {
			return { success: false, message: 'Design asset export canceled.' };
		}
		fs.writeFileSync(result.filePath, JSON.stringify(bundle, null, 2));
		return { success: true, message: 'Design assets exported.', path: result.filePath };
	});

	ipcMain.handle('ops:importDesignAssets', async (event): Promise<OperationResult> => {
		assertOperatorSender(event);
		const result = await dialog.showOpenDialog({
			title: 'Import slide design assets',
			properties: ['openFile'],
			filters: [{ name: 'PraiseDeck Design Assets', extensions: ['json'] }]
		});
		if (result.canceled || !result.filePaths[0]) {
			return { success: false, message: 'Design asset import canceled.' };
		}
		return importDesignAssetsBundle(result.filePaths[0]);
	});

	ipcMain.handle('ops:importSongsText', async (event): Promise<OperationResult> => {
		assertOperatorSender(event);
		const result = await dialog.showOpenDialog({
			title: 'Import songs from text file',
			properties: ['openFile'],
			filters: [
				{ name: 'Text Files', extensions: ['txt', 'md'] },
				{ name: 'All Files', extensions: ['*'] }
			]
		});
		if (result.canceled || !result.filePaths[0]) {
			return { success: false, message: 'Song import canceled.' };
		}
		return importSongsFromText(result.filePaths[0]);
	});

	ipcMain.handle('ops:createDemoService', (event): OperationResult => {
		assertOperatorSender(event);
		return createDemoService();
	});
}
