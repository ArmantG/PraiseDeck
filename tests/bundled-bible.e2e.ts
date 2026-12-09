import { _electron, expect, test, type ElectronApplication } from '@playwright/test';
import electronPath from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let app: ElectronApplication | undefined;
let tmpDir = '';

test.afterEach(async () => {
	await app?.close();
	app = undefined;
	if (tmpDir) {
		fs.rmSync(tmpDir, { recursive: true, force: true });
		tmpDir = '';
	}
});

test('installs bundled KJV once on first launch and stays deleted if removed', async () => {
	tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'praisedeck-bundled-bible-'));
	const profileDir = path.join(tmpDir, 'profile');
	const packagedApp = process.env.PRAISEDECK_E2E_APP;

	app = await _electron.launch({
		executablePath: packagedApp ?? (electronPath as unknown as string),
		args: [...(packagedApp ? [] : ['electron/dist/main.js']), `--user-data-dir=${profileDir}`],
		env: {
			...process.env,
			CHURCH_PRESENTATION_DB_PATH: path.join(tmpDir, 'bible.db'),
			CHURCH_PRESENTATION_FORCE_PACKAGED_RUNTIME: '1',
			ELECTRON_DISABLE_SECURITY_WARNINGS: 'true'
		}
	});

	const page = await app.firstWindow();
	await page.waitForFunction(() => Boolean(window.electronAPI));

	await expect
		.poll(
			async () => {
				const bibles = await page.evaluate(() => window.electronAPI.db.bibles.list());
				return bibles.find((bible) => bible.abbreviation === 'KJV')?.id ?? null;
			},
			{ timeout: 20_000 }
		)
		.not.toBeNull();

	const bibles = await page.evaluate(() => window.electronAPI.db.bibles.list());
	const kjv = bibles.find((bible) => bible.abbreviation === 'KJV');
	expect(kjv).toBeDefined();
	expect(kjv?.name).toBe('King James Version');

	const stats = await page.evaluate((id) => window.electronAPI.db.bibles.stats(id), kjv!.id);
	expect(stats.bookCount).toBe(66);
	expect(stats.verseCount).toBe(31102);

	const refs = [
		['Psalm 23', 'Psalms', 6],
		['Song of Songs 2:1', 'Song of Solomon', 1],
		['1 Sam 17:45', '1 Samuel', 1],
		['1 Cor 13:4-7', '1 Corinthians', 4],
		['Phil 4:13', 'Philippians', 1],
		['Rev 21:4', 'Revelation', 1]
	] as const;
	for (const [query, expectedBook, expectedCount] of refs) {
		const res = await page.evaluate(
			({ id, query }) => window.electronAPI.db.bibles.searchReference(id, query),
			{ id: kjv!.id, query }
		);
		expect(res.verses).toHaveLength(expectedCount);
		expect(res.verses[0]?.book).toBe(expectedBook);
	}

	const markerPath = path.join(profileDir, 'bundled-kjv-installed');
	expect(fs.existsSync(markerPath)).toBe(true);

	await page.evaluate((id) => window.electronAPI.db.bibles.delete(id), kjv!.id);
	await page.reload();
	await page.waitForFunction(() => Boolean(window.electronAPI));

	const reinstalled = await page.evaluate(() => window.electronAPI.db.bibles.installBundled());
	expect(reinstalled).toBeNull();
	const afterList = await page.evaluate(() => window.electronAPI.db.bibles.list());
	expect(afterList).toEqual([]);
});
