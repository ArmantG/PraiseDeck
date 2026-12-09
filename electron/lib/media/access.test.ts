import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { closeDatabase, getRawDb, initDatabase } from '../db';
import { allowMediaPath, isMediaPathAllowed } from './access';

vi.mock('electron', () => ({
	app: { getPath: () => userData }
}));

let root: string;
let userData: string;

beforeEach(() => {
	root = fs.mkdtempSync(path.join(os.tmpdir(), 'praisedeck-media-test-'));
	userData = path.join(root, 'user');
	fs.mkdirSync(userData);
	vi.stubEnv('PRAISEDECK_DB_PATH', path.join(userData, 'test.db'));
	initDatabase();
});

afterEach(() => {
	closeDatabase();
	vi.unstubAllEnvs();
	fs.rmSync(root, { recursive: true, force: true });
});

function makeFile(file: string) {
	fs.writeFileSync(file, '');
	return file;
}

test('allows app-owned and selected files, and rejects prefix collisions and symlink escapes', () => {
	const inside = makeFile(path.join(userData, 'safe.png'));
	const sibling = path.join(root, 'user-sibling');
	fs.mkdirSync(sibling);
	const outside = makeFile(path.join(sibling, 'outside.png'));
	const link = path.join(userData, 'link.png');
	fs.symlinkSync(outside, link);
	expect(isMediaPathAllowed(inside)).toBe(true);
	expect(isMediaPathAllowed(link)).toBe(false);
	expect(isMediaPathAllowed(outside)).toBe(false);
	expect(isMediaPathAllowed(userData)).toBe(false);
	expect(isMediaPathAllowed('safe.png')).toBe(false);
	expect(isMediaPathAllowed(inside + '\x00')).toBe(false);

	allowMediaPath(link);
	expect(isMediaPathAllowed(link)).toBe(true);
	fs.unlinkSync(link);
	expect(isMediaPathAllowed(link)).toBe(false);
	fs.symlinkSync(makeFile(path.join(sibling, 'replacement.png')), link);
	expect(isMediaPathAllowed(link)).toBe(false);
});

test('allows persisted media and nested service slide backgrounds', () => {
	const db = getRawDb();
	const media = makeFile(path.join(root, 'video.mp4'));
	const subtitle = makeFile(path.join(root, 'subtitle.vtt'));
	const background = makeFile(path.join(root, 'background.png'));
	db.prepare(
		'INSERT INTO media_items (id, name, file_path, media_type, subtitle_path, created_at) VALUES (?, ?, ?, ?, ?, 0)'
	).run('media', 'Media', media, 'video', subtitle);
	db.prepare('INSERT INTO services (id, name, created_at, updated_at) VALUES (?, ?, 0, 0)').run(
		'service',
		'Service'
	);
	db.prepare(
		'INSERT INTO service_items (id, service_id, item_type, sequence_order, custom_data, created_at) VALUES (?, ?, ?, 0, ?, 0)'
	).run(
		'item',
		'service',
		'slide_group',
		JSON.stringify({ slides: [{ theme: { background_image_path: background } }] })
	);
	expect(isMediaPathAllowed(media)).toBe(true);
	expect(isMediaPathAllowed(subtitle)).toBe(true);
	expect(isMediaPathAllowed(background)).toBe(true);
});
