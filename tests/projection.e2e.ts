import { _electron, expect, test, type ElectronApplication, type Page } from '@playwright/test';
import electronPath from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import JSZip from 'jszip';

let app: ElectronApplication;
let operator: Page;
let live: Page;
let temporaryDirectory: string;

test.beforeEach(async () => {
	temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'praisedeck-projection-'));
	const packagedApp = process.env.PRAISEDECK_E2E_APP;
	app = await _electron.launch({
		executablePath: packagedApp ?? (electronPath as unknown as string),
		args: [
			...(packagedApp ? [] : ['electron/dist/main.js']),
			`--user-data-dir=${path.join(temporaryDirectory, 'profile')}`
		],
		env: {
			...process.env,
			CHURCH_PRESENTATION_DB_PATH: path.join(temporaryDirectory, 'test.db'),
			CHURCH_PRESENTATION_FORCE_PACKAGED_RUNTIME: '1',
			PRAISEDECK_SKIP_BUNDLED_BIBLE: '1'
		}
	});
	operator = await app.firstWindow();
	await operator.waitForFunction(() => Boolean(window.electronAPI));
	const opened = app.waitForEvent('window');
	await operator.evaluate(() => window.electronAPI.output.openWindow());
	live = await opened;
	await live.locator('[data-live-output-route]').waitFor();
});

test.afterEach(async () => {
	await app?.close();
	fs.rmSync(temporaryDirectory, { recursive: true, force: true });
});

async function project(
	body: string,
	padding = '96px 120px',
	font = 'Inter, Segoe UI, system-ui, sans-serif'
) {
	await operator.evaluate(
		async ({ body, padding, font }) => {
			const theme = (await window.electronAPI.db.themes.list()).find((t) => t.type === 'lyrics')!;
			await window.electronAPI.output.goLive({
				type: 'text',
				body,
				theme: { ...theme, padding, font_size: '4.5rem', font_family: font }
			});
		},
		{ body, padding, font }
	);
	await live.locator('.slide-output-copy-text').waitFor();
	await live.evaluate(() => document.fonts.ready);
}

test('the operator theme persists independently of the live slide', async () => {
	const themePicker = operator.getByRole('combobox', { name: 'App theme' });
	const shell = operator.locator('[data-operator-theme]');
	await expect(themePicker).toHaveValue('dark');
	await expect(shell).toHaveCSS('background-color', 'rgb(17, 19, 23)');

	await project('Grace and peace');
	const liveSlide = live.locator('.slide-output-copy-text');
	const liveBackground = live.locator('.slide-output-text');
	const slideColor = await liveSlide.evaluate((element) => getComputedStyle(element).color);
	const slideBackgroundColor = await liveBackground.evaluate(
		(element) => getComputedStyle(element).backgroundColor
	);

	await themePicker.selectOption('light');
	await expect(shell).toHaveAttribute('data-operator-theme', 'light');
	await expect(liveSlide).toHaveText('Grace and peace');
	await expect(liveSlide).toHaveCSS('color', slideColor);
	await expect(liveBackground).toHaveCSS('background-color', slideBackgroundColor);
	await expect(live.locator('[data-operator-theme]')).toHaveCount(0);

	await operator.reload();
	await expect(themePicker).toHaveValue('light');
});

test('long text fits inside the projection canvas', async () => {
	await project(Array(8).fill('Wide words worship wonderful wisdom everlasting').join('\n'));
	await expect
		.poll(async () =>
			live.evaluate(() => {
				const stage = document.querySelector<HTMLElement>('.output-stage')!;
				const copy = document.querySelector<HTMLElement>('.slide-output-copy-text')!;
				return copy.offsetTop + copy.offsetHeight <= stage.clientHeight - 95;
			})
		)
		.toBe(true);
});

test('all bundled font choices fit long text after switching slides', async () => {
	const body = Array(12).fill('Wonderful grace, everlasting mercy and peace to all.').join('\n');
	for (const family of ['Source Sans 3', 'EB Garamond', 'Cinzel', 'Cormorant Garamond', 'Inter']) {
		await project(body, '96px 120px', `"${family} Variable", serif`);
		await expect
			.poll(() =>
				live.locator('.slide-output-copy-text').evaluate((copy) => {
					const element = copy as HTMLElement;
					return (
						element.offsetTop >= 95 &&
						element.offsetTop + element.offsetHeight <= 625 &&
						element.scrollWidth <= 1040
					);
				})
			)
			.toBe(true);
	}
});

test('long scripture and its reference both fit the safe area', async () => {
	await operator.evaluate(async () => {
		const theme = (await window.electronAPI.db.themes.list()).find((t) => t.type === 'bible')!;
		await window.electronAPI.output.goLive({
			type: 'bible',
			body: Array(12).fill('1 Grace and peace to you, and mercy for all generations.').join('\n'),
			reference: 'Sample passage 1:1–12',
			translation: 'Test translation',
			theme: {
				...theme,
				padding: '96px 120px',
				font_size: '4.5rem',
				font_family: '"EB Garamond Variable", serif'
			}
		});
	});
	await expect
		.poll(() =>
			live.locator('.slide-output-bible').evaluate((container) => {
				const copy = container.querySelector<HTMLElement>('.slide-output-copy')!;
				const footer = container.querySelector('footer')!;
				return (
					copy.offsetTop >= 95 &&
					footer.offsetTop + footer.offsetHeight <= 625 &&
					copy.offsetTop + copy.offsetHeight < footer.offsetTop
				);
			})
		)
		.toBe(true);
});

test('editor actions stay inside a 900-pixel window', async () => {
	await app.evaluate(({ BrowserWindow }) => {
		BrowserWindow.getAllWindows()
			.find((w) => !w.webContents.getURL().includes('/live'))!
			.setContentSize(900, 600);
	});
	for (const route of ['/slides', '/songs', '/bible']) {
		await operator.goto(`app://localhost${route}`);
		await operator.locator('.ds-editor-layout').waitFor();
		await expect
			.poll(() =>
				operator.evaluate(() =>
					[...document.querySelectorAll('main button, main input, main select, main textarea')]
						.filter((el) => {
							const box = el.getBoundingClientRect();
							return box.width > 0 && (box.right > innerWidth + 1 || box.left < 0);
						})
						.map((el) => el.textContent?.trim() || el.tagName)
				)
			)
			.toEqual([]);
	}
});

test('saved Inter styles use the bundled font', async () => {
	await project('Grace and peace');
	const cdp = await live.context().newCDPSession(live);
	await cdp.send('DOM.enable');
	await cdp.send('CSS.enable');
	const { root } = await cdp.send('DOM.getDocument');
	const { nodeId } = await cdp.send('DOM.querySelector', {
		nodeId: root.nodeId,
		selector: '.slide-output-copy-text'
	});
	const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
	expect(fonts.some((font) => font.isCustomFont && font.familyName.includes('Inter'))).toBe(true);
});

test('text placement is independent of output window size', async () => {
	await project('Grace and peace', '18vh 88px 36vh');
	const positions: string[] = [];
	for (const [width, height] of [
		[640, 360],
		[960, 540]
	]) {
		await app.evaluate(
			({ BrowserWindow }, { width, height }) => {
				BrowserWindow.getAllWindows()
					.find((w) => w.webContents.getURL().includes('/live'))!
					.setContentSize(width, height);
			},
			{ width, height }
		);
		await live.waitForFunction((target) => innerHeight === target, height);
		positions.push(
			await live.locator('.slide-output-text').evaluate((el) => getComputedStyle(el).padding)
		);
	}
	expect(positions[0]).toBe(positions[1]);
});

test('Paper scripture references use the readable theme foreground', async () => {
	await operator.evaluate(async () => {
		const theme = (await window.electronAPI.db.themes.list()).find((t) => t.type === 'bible')!;
		await window.electronAPI.output.goLive({
			type: 'bible',
			body: '1 Grace and peace to you.',
			reference: 'Sample 1:1',
			theme: { ...theme, background_color: '#f7f2e8', text_color: '#201b18' }
		});
	});
	await expect(live.locator('.slide-output-bible footer')).toHaveCSS('color', 'rgb(32, 27, 24)');
});

test('output controls respond while a full Bible is importing', async () => {
	const filePath = path.join(temporaryDirectory, 'large-bible.xml');
	const chapters = Array.from(
		{ length: 50 },
		(_, c) =>
			`<c n="${c + 1}">${Array.from({ length: 40 }, (_, v) => `<v n="${v + 1}">Grace and peace, mercy and wisdom for every generation.</v>`).join('')}</c>`
	).join('');
	fs.writeFileSync(
		filePath,
		`<bible n="Responsiveness fixture">${Array.from({ length: 66 }, (_, b) => `<b n="Book ${b + 1}">${chapters}</b>`).join('')}</bible>`
	);
	const result = await operator.evaluate(async (filePath) => {
		const events: string[] = [];
		const importing = window.electronAPI.db.bibles.importXml(filePath).then((result) => {
			events.push('import');
			return result;
		});
		await window.electronAPI.output.setMode('blank');
		events.push('output');
		const imported = await importing;
		return { events, verseCount: imported.verseCount };
	}, filePath);
	expect(result.events).toEqual(['output', 'import']);
	expect(result.verseCount).toBe(132_000);
	await expect(
		operator.evaluate((filePath) => window.electronAPI.db.bibles.importXml(filePath), filePath)
	).rejects.toThrow(/already/);
});

test('restore rejects invalid files without replacing the current database', async () => {
	const invalidPath = path.join(temporaryDirectory, 'invalid.db');
	fs.writeFileSync(invalidPath, 'This is not a SQLite database.');
	await app.evaluate(
		({ app, dialog }, { directory, invalidPath }) => {
			app.setPath('documents', directory);
			dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [invalidPath] });
		},
		{ directory: temporaryDirectory, invalidPath }
	);
	const before = await operator.evaluate(() => window.electronAPI.db.services.list());
	await expect(operator.evaluate(() => window.electronAPI.ops.restoreDatabase())).rejects.toThrow(
		/valid|backup|database/i
	);
	expect(await operator.evaluate(() => window.electronAPI.db.services.list())).toEqual(before);
});

test('church backup restores media and subtitles after the original files are gone', async () => {
	const mediaPath = path.join(temporaryDirectory, 'portable.svg');
	const subtitlePath = path.join(temporaryDirectory, 'portable.vtt');
	const archivePath = path.join(temporaryDirectory, 'church.praisedeck-backup');
	fs.writeFileSync(mediaPath, '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');
	fs.writeFileSync(subtitlePath, 'WEBVTT\n\n00:00.000 --> 00:01.000\nGrace');
	await app.evaluate(
		({ app, dialog }, { directory, archivePath }) => {
			app.setPath('documents', directory);
			dialog.showSaveDialog = async () => ({ canceled: false, filePath: archivePath });
			dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [archivePath] });
		},
		{ directory: temporaryDirectory, archivePath }
	);
	const mediaId = await operator.evaluate(
		async ({ mediaPath, subtitlePath }) => {
			const api = window.electronAPI;
			const media = await api.db.media.add(mediaPath);
			await api.db.media.setSubtitle(media.id, { subtitlePath, subtitleSourcePath: subtitlePath });
			const theme = (await api.db.themes.list())[0];
			await api.db.themes.update(theme.id, { background_image_path: mediaPath });
			const service = await api.db.services.create({ name: 'Portable library' });
			await api.db.serviceItems.add(service.id, {
				item_type: 'image',
				snapshot_title: 'Portable image',
				custom_data: JSON.stringify({ filePath: mediaPath })
			});
			return media.id;
		},
		{ mediaPath, subtitlePath }
	);
	await operator.goto('app://localhost/diagnostics');
	await operator.getByRole('button', { name: 'Export church backup', exact: true }).click();
	await expect.poll(() => fs.existsSync(archivePath)).toBe(true);
	const zip = await JSZip.loadAsync(fs.readFileSync(archivePath));
	expect(zip.file('backup.json')).not.toBeNull();
	fs.unlinkSync(mediaPath);
	fs.unlinkSync(subtitlePath);
	await operator.evaluate(() => window.electronAPI.ops.restoreDatabase());
	const db = new DatabaseSync(path.join(temporaryDirectory, 'test.db'), { readOnly: true });
	try {
		const media = db.prepare('SELECT * FROM media_items WHERE id = ?').get(mediaId)!;
		expect(media.file_path).not.toBe(mediaPath);
		expect(fs.readFileSync(String(media.file_path), 'utf8')).toContain('<svg');
		expect(fs.readFileSync(String(media.subtitle_path), 'utf8')).toContain('Grace');
		expect(media.subtitle_source_path).toBe(media.subtitle_path);
		const item = db
			.prepare("SELECT custom_data FROM service_items WHERE snapshot_title = 'Portable image'")
			.get()!;
		expect(JSON.parse(String(item.custom_data)).filePath).toBe(media.file_path);
		expect(
			db.prepare('SELECT id FROM themes WHERE background_image_path = ?').all(media.file_path)
		).toHaveLength(1);
	} finally {
		db.close();
	}
});

test('church backup rejects missing media and preserves an existing backup', async () => {
	const mediaPath = path.join(temporaryDirectory, 'missing.svg');
	const archivePath = path.join(temporaryDirectory, 'existing.praisedeck-backup');
	fs.writeFileSync(mediaPath, '<svg xmlns="http://www.w3.org/2000/svg"/>');
	await operator.evaluate((filePath) => window.electronAPI.db.media.add(filePath), mediaPath);
	fs.unlinkSync(mediaPath);
	fs.writeFileSync(archivePath, 'keep previous backup');
	await app.evaluate(({ dialog }, filePath) => {
		dialog.showSaveDialog = async () => ({ canceled: false, filePath });
	}, archivePath);
	await expect(operator.evaluate(() => window.electronAPI.ops.backupLibrary())).rejects.toThrow(
		/missing|unavailable/i
	);
	expect(fs.readFileSync(archivePath, 'utf8')).toBe('keep previous backup');
});

test('corrupt church backup preserves current data and removes extracted files', async () => {
	const archivePath = path.join(temporaryDirectory, 'corrupt.praisedeck-backup');
	await app.evaluate(
		({ app, dialog }, { directory, archivePath }) => {
			app.setPath('documents', directory);
			dialog.showSaveDialog = async () => ({ canceled: false, filePath: archivePath });
			dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [archivePath] });
		},
		{ directory: temporaryDirectory, archivePath }
	);
	await operator.evaluate(() => window.electronAPI.ops.backupLibrary());
	const zip = await JSZip.loadAsync(fs.readFileSync(archivePath));
	const database = await zip.file('library.db')!.async('nodebuffer');
	database[100] ^= 1;
	zip.file('library.db', database);
	fs.writeFileSync(archivePath, await zip.generateAsync({ type: 'nodebuffer' }));
	const before = await operator.evaluate(() => window.electronAPI.db.services.list());
	await expect(operator.evaluate(() => window.electronAPI.ops.restoreDatabase())).rejects.toThrow(
		/corrupt/i
	);
	expect(await operator.evaluate(() => window.electronAPI.db.services.list())).toEqual(before);
	const root = await app.evaluate(({ app }) => app.getPath('userData'));
	const restored = path.join(root, 'restored-assets');
	expect(fs.existsSync(restored) ? fs.readdirSync(restored) : []).toEqual([]);
});

test('restore safety backup includes the latest WAL changes and blocks stale database access', async () => {
	const backupPath = path.join(temporaryDirectory, 'earlier.db');
	await app.evaluate(
		({ app, dialog }, { directory, backupPath }) => {
			app.setPath('documents', directory);
			dialog.showSaveDialog = async () => ({ canceled: false, filePath: backupPath });
			dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [backupPath] });
		},
		{ directory: temporaryDirectory, backupPath }
	);
	await operator.evaluate(() => window.electronAPI.ops.backupDatabase());
	await operator.evaluate(() =>
		window.electronAPI.db.services.create({ name: 'Latest service in WAL' })
	);
	expect(fs.statSync(path.join(temporaryDirectory, 'test.db-wal')).size).toBeGreaterThan(0);
	await operator.evaluate(() => window.electronAPI.ops.restoreDatabase());
	const safetyPath = path.join(
		temporaryDirectory,
		fs
			.readdirSync(temporaryDirectory)
			.find((name) => name.startsWith('praisedeck-before-restore-') && name.endsWith('.db'))!
	);
	const names = [safetyPath, path.join(temporaryDirectory, 'test.db')].map((file) => {
		const db = new DatabaseSync(file, { readOnly: true });
		try {
			return db
				.prepare('SELECT name FROM services')
				.all()
				.map((row) => row.name);
		} finally {
			db.close();
		}
	});
	expect(names[0]).toContain('Latest service in WAL');
	expect(names[1]).not.toContain('Latest service in WAL');
	await expect(operator.evaluate(() => window.electronAPI.db.services.list())).rejects.toThrow(
		/restart/i
	);
});

test('readiness measures the actual song font and identifies the slide needing attention', async () => {
	const serviceId = await operator.evaluate(async () => {
		const api = window.electronAPI;
		const base = (await api.db.themes.list()).find((t) => t.type === 'lyrics')!;
		await api.db.themes.update(base.id, { ...base, font_size: '1rem' });
		const song = await api.db.songs.create({
			title: 'Small type hymn',
			raw_lyrics: 'Grace and peace',
			sections: [
				{
					section_type: 'verse',
					section_label: 'Verse 1',
					sequence_order: 0,
					lyrics: 'Grace and peace'
				}
			]
		});
		const service = await api.db.services.create({ name: 'Measured readiness' });
		await api.db.serviceItems.add(service.id, {
			item_type: 'song',
			library_song_id: song.id,
			snapshot_title: song.title,
			theme_id: base.id
		});
		localStorage.setItem(
			'praisedeck:last-session',
			JSON.stringify({
				serviceId: service.id,
				selectedItemId: null,
				selectedSlideIndex: 0,
				liveItemId: null,
				liveSlideIndex: 0,
				savedAt: Date.now()
			})
		);
		return service.id;
	});
	await operator.goto('app://localhost/readiness');
	await operator.bringToFront();
	await expect(operator.getByText('Measured readiness', { exact: false }).first()).toBeVisible();
	await operator.getByRole('button', { name: 'Run checks', exact: true }).click();
	await expect(operator.getByText('Small type hymn · Slide 1', { exact: false })).toBeVisible();
	await operator.screenshot({ path: test.info().outputPath('readiness.png') });
	await operator.getByRole('button', { name: 'Review slide', exact: true }).click();
	await expect(operator).toHaveURL(/\/runner$/);
	expect(
		await operator.evaluate(
			() => JSON.parse(localStorage.getItem('praisedeck:last-session')!).serviceId
		)
	).toBe(serviceId);
	expect(await operator.evaluate(() => window.electronAPI.output.getState())).toMatchObject({
		currentSlide: null
	});
});
