import { _electron, expect, test, type ElectronApplication, type Page } from '@playwright/test';
import electronPath from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let app: ElectronApplication | undefined;
let tmpDir = '';

async function launchApp(options?: { crashReason?: string }): Promise<{
	app: ElectronApplication;
	page: Page;
	profileDir: string;
}> {
	tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'praisedeck-features-'));
	const profileDir = path.join(tmpDir, 'profile');
	fs.mkdirSync(profileDir, { recursive: true });
	if (options?.crashReason) {
		fs.writeFileSync(path.join(profileDir, 'crash-pending'), `${options.crashReason}\n`);
	}

	const packagedApp = process.env.PRAISEDECK_E2E_APP;
	app = await _electron.launch({
		executablePath: packagedApp ?? (electronPath as unknown as string),
		args: [...(packagedApp ? [] : ['electron/dist/main.js']), `--user-data-dir=${profileDir}`],
		env: {
			...process.env,
			CHURCH_PRESENTATION_DB_PATH: path.join(tmpDir, 'features.db'),
			CHURCH_PRESENTATION_FORCE_PACKAGED_RUNTIME: '1',
			PRAISEDECK_SKIP_BUNDLED_BIBLE: '1',
			ELECTRON_DISABLE_SECURITY_WARNINGS: 'true'
		}
	});
	const page = await app.firstWindow();
	await page.waitForFunction(() => Boolean(window.electronAPI));
	return { app, page, profileDir };
}

test.afterEach(async () => {
	await app?.close();
	app = undefined;
	if (tmpDir) {
		fs.rmSync(tmpDir, { recursive: true, force: true });
		tmpDir = '';
	}
});

test('first-run guide, starter hymns, duplicate detection, and SongSelect .usr/.txt import', async () => {
	const { page } = await launchApp();

	const welcome = page.getByRole('heading', { name: 'Welcome to PraiseDeck' });
	await expect(welcome).toBeVisible();
	await page.getByRole('button', { name: 'Dismiss' }).click();
	await expect(welcome).toBeHidden();
	await page.reload();
	await page.waitForFunction(() => Boolean(window.electronAPI));
	await expect(welcome).toBeHidden();

	await page.getByRole('link', { name: 'Songs', exact: true }).click();
	await page.getByRole('button', { name: 'Import songs' }).click();
	await expect(page.getByRole('heading', { name: 'Import songs' })).toBeVisible();
	// Seeded database starts with Amazing Grace, so 29 of 30 starter hymns are new.
	await expect(page.getByText('29 of 30 new')).toBeVisible();

	await page.getByRole('button', { name: /Load 30 starter hymns/ }).click();
	await expect(page.getByText('29 of 30 selected')).toBeVisible();
	await expect(page.getByText('1 already in library or repeated')).toBeVisible();

	await page.getByRole('button', { name: 'Select none' }).click();
	await expect(page.getByText('0 of 30 selected')).toBeVisible();

	const checkboxes = page.locator(
		'section[aria-labelledby="review-import-title"] input[type="checkbox"]'
	);
	await checkboxes.nth(1).check();
	await checkboxes.nth(2).check();
	await page.getByRole('button', { name: 'Import 2 songs' }).click();
	await expect(page.getByText('Imported 2 songs.')).toBeVisible();

	// Re-open import page to verify duplicate detection against newly imported songs.
	await page.getByRole('button', { name: 'Back to songs' }).click();
	await page.getByRole('button', { name: 'Import songs' }).click();
	await expect(page.getByText('27 of 30 new')).toBeVisible();
	await page.getByRole('button', { name: /Load 30 starter hymns/ }).click();
	await expect(page.getByText('3 already in library or repeated')).toBeVisible();
	await expect(page.getByText('27 of 30 selected')).toBeVisible();
	await page.getByRole('button', { name: 'Clear list' }).click();

	// Paste CCLI SongSelect .txt format and confirm CCLI # saved without footer slides.
	const songSelectTxt = `How Great Is Our God

Verse 1
The splendor of the King

Chorus
How great is our God

CCLI Song # 4348399
Chris Tomlin | Ed Cash | Jesse Reeves
© 2004 sixsteps Music
For use solely with the SongSelect® Terms of Use. All rights reserved. www.ccli.com`;

	await page.getByLabel(/Paste lyrics or SongSelect text/).fill(songSelectTxt);
	await page.getByRole('button', { name: 'Add pasted lyrics' }).click();
	await expect(page.getByText('CCLI #4348399')).toBeVisible();
	await page.getByRole('button', { name: 'Import 1 song' }).click();
	await expect(page.getByText('CCLI #4348399')).toBeHidden();
	await expect(page.getByText('Imported 1 song.')).toBeVisible();

	// Import a CCLI SongSelect .usr file.
	const usrPath = path.join(tmpDir, 'Grace.usr');
	fs.writeFileSync(
		usrPath,
		`[File]\nType=SongSelect Import File\nVersion=3.0\n\n[S A4768151]\nTitle=SongSelect Test Hymn\nAuthor=Author One | Author Two\nCopyright=Public Domain\nKeys=D\nFields=Verse 1/tChorus/t\nWords=Line one/nLine two/tChorus line/t`
	);
	await page.locator('input[type="file"]').setInputFiles(usrPath);
	await expect(page.getByText('CCLI #4768151')).toBeVisible();
	await page.getByRole('button', { name: 'Import 1 song' }).click();
	await expect(page.getByText('CCLI #4768151')).toBeHidden();
	await expect(page.getByText('Imported 1 song.').last()).toBeVisible();

	const songs = await page.evaluate(() => window.electronAPI.db.songs.list());
	const howGreat = songs.find((s) => s.title === 'How Great Is Our God');
	expect(howGreat?.ccli_number).toBe('4348399');
	expect(howGreat?.sections).toHaveLength(2);
	const usrSong = songs.find((s) => s.title === 'SongSelect Test Hymn');
	expect(usrSong?.ccli_number).toBe('4768151');
	expect(usrSong?.author).toBe('Author One, Author Two');
	expect(usrSong?.sections).toHaveLength(2);
});

test('per-service song order, rehearsal isolation, and stage display lifecycle', async () => {
	const { app: electronApp, page } = await launchApp();

	const seeded = await page.evaluate(async () => {
		const api = window.electronAPI;
		const song = await api.db.songs.create({
			title: 'Order Song',
			author: 'Tester',
			raw_lyrics: 'First verse\n\nSecond chorus',
			sections: [
				{
					section_type: 'verse',
					section_label: 'Verse 1',
					sequence_order: 0,
					lyrics: 'First verse'
				},
				{
					section_type: 'chorus',
					section_label: 'Chorus',
					sequence_order: 1,
					lyrics: 'Second chorus'
				}
			]
		});
		const mainService = await api.db.services.create({
			name: 'Sunday Morning',
			date: '2026-12-09'
		});
		await api.db.serviceItems.add(mainService.id, {
			item_type: 'song',
			library_song_id: song.id,
			snapshot_title: song.title,
			snapshot_data: JSON.stringify({ title: song.title, sections: song.sections })
		});
		await api.db.serviceItems.add(mainService.id, {
			item_type: 'slide_group',
			snapshot_title: 'Announcements',
			custom_data: JSON.stringify({
				slides: [
					{ title: 'Welcome', body: 'Welcome to church' },
					{ title: 'Prayer', body: 'Midweek prayer on Wednesday' }
				]
			})
		});
		const otherService = await api.db.services.create({
			name: 'Evening Prayer',
			date: '2026-12-09'
		});
		await api.db.serviceItems.add(otherService.id, {
			item_type: 'slide_group',
			snapshot_title: 'Call to Worship',
			custom_data: JSON.stringify({ slides: [{ title: 'Psalm 100', body: 'Shout for joy' }] })
		});
		return { songId: song.id, mainId: mainService.id, otherId: otherService.id };
	});

	await page.reload();
	await page.waitForFunction(() => Boolean(window.electronAPI));
	await page
		.locator('article', { hasText: 'Sunday Morning' })
		.getByRole('button', { name: 'Open' })
		.click();
	await expect(page.getByRole('button', { name: 'Go Live' })).toBeVisible();

	// Send item 1 live to output window and verify projector text.
	const liveOpened = electronApp.waitForEvent('window');
	await page.getByRole('button', { name: 'Open output' }).click();
	const livePage = await liveOpened;
	await livePage.locator('[data-live-output-route]').waitFor();

	await page.getByRole('button', { name: 'Go Live' }).click();
	await expect(livePage.locator('.slide-output-copy-text')).toHaveText('First verse');

	// Song order locked while live, then editable when taken off live.
	const songOrderDetails = page.locator('details', { hasText: 'Song order for this service' });
	await songOrderDetails.locator('summary').click();
	await expect(
		songOrderDetails.getByText('Take this song off live to change its order.')
	).toBeVisible();

	// Open Stage display and confirm current + next slides update.
	const stageOpened = electronApp.waitForEvent('window');
	await page.getByRole('button', { name: 'Stage display' }).click();
	const stagePage = await stageOpened;
	await expect(stagePage.locator('.current-text')).toHaveText('First verse');
	await expect(stagePage.locator('.next-text')).toHaveText('Second chorus');
	await expect(page.getByRole('button', { name: 'Close stage display' })).toBeVisible();

	// Enable rehearsal: live projector MUST stay on First verse while stage/cue advance!
	await page.getByRole('button', { name: 'Rehearse' }).click();
	await expect(page.getByText('Rehearsal mode active')).toBeVisible();
	// Rehearsal pauses the live item; song order must stay locked for that paused live song.
	await expect(
		songOrderDetails.getByText('Take this song off live to change its order.')
	).toBeVisible();

	await page.getByRole('button', { name: 'Go Live' }).click();
	await page.getByRole('button', { name: 'Next', exact: true }).click();
	await expect(stagePage.locator('.current-text')).toHaveText('Second chorus');
	await expect(livePage.locator('.slide-output-copy-text')).toHaveText('First verse');

	// External OS close of stage window updates Runner toggle cleanly.
	await stagePage.close();
	await expect(page.getByRole('button', { name: 'Stage display' })).toBeVisible();

	// Switch service while rehearsing resets rehearsal state cleanly.
	await page.getByRole('link', { name: 'Home', exact: true }).click();
	await page
		.locator('article', { hasText: 'Evening Prayer' })
		.getByRole('button', { name: 'Open' })
		.click();
	await expect(page.getByText('Rehearsal mode active')).toBeHidden();

	// Switch back, clear live, and customize per-service song order without altering library song.
	await page.getByRole('link', { name: 'Home', exact: true }).click();
	await page
		.locator('article', { hasText: 'Sunday Morning' })
		.getByRole('button', { name: 'Open' })
		.click();
	await page.getByRole('button', { name: 'Clear live' }).click();
	await songOrderDetails.locator('summary').click();
	await songOrderDetails.getByRole('button', { name: 'Chorus' }).click();
	await expect(page.getByText('Song order for this service (customised)')).toBeVisible();
	await expect(page.getByText('3 slides')).toBeVisible();

	const librarySong = await page.evaluate(
		(id) => window.electronAPI.db.songs.get(id),
		seeded.songId
	);
	expect(librarySong?.sections).toHaveLength(2);
	expect(seeded.mainId).not.toBe(seeded.otherId);
});

test('crash recovery notice announces crash once and deletes marker file', async () => {
	const { page, profileDir } = await launchApp({ crashReason: '2026-12-09 uncaughtException' });
	const markerPath = path.join(profileDir, 'crash-pending');

	await expect(
		page.getByText('PraiseDeck closed unexpectedly last time. Open Diagnostics')
	).toBeVisible();
	await expect.poll(() => fs.existsSync(markerPath)).toBe(false);
});
