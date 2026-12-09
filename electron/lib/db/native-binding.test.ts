import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { sqliteNativeBinding } from './native-binding';

describe('worker SQLite binding resolution', () => {
	test('prefers modern prebuilds when both layouts are present', () => {
		const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sqlite-binding-'));
		try {
			fs.mkdirSync(path.join(root, 'prebuilds'));
			for (const target of ['darwin', 'win32', 'linux', 'linuxmusl']) {
				fs.writeFileSync(path.join(root, 'prebuilds', `${target}-${process.arch}.node`), '');
			}
			fs.mkdirSync(path.join(root, 'build', 'Release'), { recursive: true });
			fs.writeFileSync(path.join(root, 'build', 'Release', 'better_sqlite3.node'), '');
			expect(sqliteNativeBinding(root)).toContain(`${path.sep}prebuilds${path.sep}`);
		} finally {
			fs.rmSync(root, { recursive: true, force: true });
		}
	});
	test('retains the native module layout used by the legacy build', () => {
		const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sqlite-binding-'));
		try {
			const binary = path.join(root, 'build', 'Release', 'better_sqlite3.node');
			fs.mkdirSync(path.dirname(binary), { recursive: true });
			fs.writeFileSync(binary, '');
			expect(sqliteNativeBinding(root)).toBe(binary);
		} finally {
			fs.rmSync(root, { recursive: true, force: true });
		}
	});
});
