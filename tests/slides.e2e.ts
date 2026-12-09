import {
	_electron as electron,
	expect,
	test as base,
	type Page,
	type ElectronApplication
} from '@playwright/test';
import electronPath from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const test = base.extend<{
	desktop: {
		page: Page;
		serviceId: string;
		groupId: string;
		app: ElectronApplication;
		tmpDir: string;
	};
}>({
	// This fixture launches Electron directly rather than Playwright's browser fixture.
	// eslint-disable-next-line no-empty-pattern
	desktop: async ({}, use) => {
		const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'praisedeck-slides-'));
		const mediaPath = path.join(tmpDir, 'interlude.png');
		fs.writeFileSync(
			mediaPath,
			Buffer.from(
				'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==',
				'base64'
			)
		);
		const packagedApp = process.env.PRAISEDECK_E2E_APP;
		const app = await electron.launch({
			executablePath: packagedApp ?? (electronPath as unknown as string),
			args: [
				...(packagedApp ? [] : ['electron/dist/main.js']),
				`--user-data-dir=${path.join(tmpDir, 'profile')}`
			],
			cwd: process.cwd(),
			env: {
				...process.env,
				CHURCH_PRESENTATION_DB_PATH: path.join(tmpDir, 'slides.db'),
				CHURCH_PRESENTATION_FORCE_PACKAGED_RUNTIME: '1',
				PRAISEDECK_SKIP_BUNDLED_BIBLE: '1',
				ELECTRON_DISABLE_SECURITY_WARNINGS: 'true'
			}
		});
		try {
			const page = await app.firstWindow();
			await page.waitForFunction(() => Boolean(window.electronAPI));
			const seeded = await page.evaluate(async (mediaPath) => {
				const api = window.electronAPI;
				const service = await api.db.services.create({ name: 'Slide workflow' });
				const group = await api.db.slideGroups.create({
					name: 'Weekly notices',
					slides: [
						{ title: 'Opening notice', body: 'Welcome everyone', font_size: '3.5rem' },
						{ title: 'Closing notice', body: 'Tea after worship', text_align: 'left' }
					]
				});
				await api.db.media.add(mediaPath);
				localStorage.setItem(
					'praisedeck:last-session',
					JSON.stringify({ serviceId: service.id, selectedSlideIndex: 0, liveSlideIndex: 0 })
				);
				return { serviceId: service.id, groupId: group.id };
			}, mediaPath);
			await page.reload();
			await use({ page, app, tmpDir, ...seeded });
		} finally {
			await app.close();
			fs.rmSync(tmpDir, { recursive: true, force: true });
		}
	}
});

test('presenter notes render Markdown, save with the service, and stay off live output', async ({
	desktop
}, testInfo) => {
	const { page, serviceId, app, tmpDir } = desktop;
	await page.getByRole('link', { name: 'Service Runner', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Presenter notes', exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await page.getByRole('button', { name: 'Add group: Weekly notices', exact: true }).click();
	await page.getByRole('button', { name: 'Presenter notes', exact: true }).click();
	const notes =
		'# A steadfast hope\n\n## Opening prayer\n\nPrivate phrase for the presenter. **Speak slowly.** *Pause here.*\n\n> Read Psalm 23 together.\n\n- Welcome\n- Pray\n\n## Closing response\n\nInvite everyone to reflect.\n\n<script>window.notesInjected = true</script><img src=x onerror="window.notesInjected = true">';
	await page.getByLabel('Markdown presenter notes', { exact: true }).fill(notes);
	await page.getByRole('button', { name: 'Save notes', exact: true }).click();
	await expect(page.getByText('Notes saved', { exact: true })).toBeVisible();
	const reading = page.getByRole('region', { name: 'Presenter notes reading view', exact: true });
	await expect(reading.getByRole('heading', { name: 'Opening prayer', exact: true })).toBeVisible();
	await expect(reading.locator('strong')).toHaveText('Speak slowly.');
	await expect(reading.locator('em')).toHaveText('Pause here.');
	await expect(reading.locator('script, img')).toHaveCount(0);
	await page.getByLabel('Presentation duration (minutes)', { exact: true }).fill('1');
	await page.getByRole('button', { name: 'Start timer', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Pause timer', exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Pause timer', exact: true }).click();
	await page.getByRole('button', { name: 'Reset timer', exact: true }).click();
	await expect(page.getByRole('timer')).toContainText('01:00');
	await page.getByRole('button', { name: 'Save notes', exact: true }).click();
	await page.getByRole('button', { name: 'Notes outline', exact: true }).click();
	await page.getByRole('button', { name: 'Jump to Closing response', exact: true }).click();
	await page.setViewportSize({ width: 1440, height: 1000 });
	await page.screenshot({ path: testInfo.outputPath('presenter-notes-desktop.png') });
	await expect(
		page.getByRole('region', { name: 'Presentation previews', exact: true })
	).toBeVisible();
	await expect(page.getByLabel('Cue slide', { exact: true })).toBeVisible();
	await page.setViewportSize({ width: 1100, height: 800 });
	await expect(
		page.getByRole('region', { name: 'Presentation previews', exact: true })
	).toBeVisible();
	await page.screenshot({ path: testInfo.outputPath('presenter-notes-compact.png') });
	const opened = app.waitForEvent('window');
	await page.evaluate(() => window.electronAPI.output.openWindow());
	const output = await opened;
	await output.locator('[data-live-output-route]').waitFor();
	await page.getByRole('button', { name: 'Go Live', exact: true }).click();
	await expect
		.poll(async () =>
			page.evaluate(async () => (await window.electronAPI.output.getState()).currentSlide?.body)
		)
		.toContain('Welcome everyone');
	expect(await output.evaluate(() => 'db' in window.electronAPI)).toBe(false);
	expect(await page.evaluate(() => 'notesInjected' in window)).toBe(false);
	await expect(output.getByText('Private phrase for the presenter.', { exact: false })).toHaveCount(
		0
	);
	await expect(output.locator('.slide-output-copy-text')).toContainText('Welcome everyone');
	await reading.press('ArrowRight');
	await expect(output.locator('.slide-output-copy-text')).toContainText('Welcome everyone');
	await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeEnabled();
	await page.getByRole('button', { name: 'Next', exact: true }).click();
	await expect(output.locator('.slide-output-copy-text')).toContainText('Tea after worship');
	await page.reload();
	await page.getByRole('button', { name: 'Presenter notes', exact: true }).click();
	await expect(
		page.getByRole('region', { name: 'Presenter notes reading view', exact: true })
	).toContainText('Private phrase for the presenter.');
	const saved = await page.evaluate((id) => window.electronAPI.db.services.get(id), serviceId);
	expect(saved?.presenter_notes).toBe(notes);
	expect(
		(await page.evaluate((id) => window.electronAPI.db.services.duplicate(id), serviceId))
			.presenter_notes
	).toBe(notes);
	const archivePath = path.join(tmpDir, 'with-notes.praisedeck-service');
	await app.evaluate(({ dialog }, filePath) => {
		dialog.showSaveDialog = async () => ({ canceled: false, filePath });
	}, archivePath);
	expect(
		(await page.evaluate((id) => window.electronAPI.ops.exportService(id), serviceId)).success
	).toBe(true);
	await app.evaluate(({ dialog }, filePath) => {
		dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] });
	}, archivePath);
	expect((await page.evaluate(() => window.electronAPI.ops.importService())).success).toBe(true);
	const imported = await page.evaluate(async () => {
		const summary = (await window.electronAPI.db.services.list()).find(
			(service) => service.name === 'Slide workflow (imported)'
		);
		return summary ? window.electronAPI.db.services.get(summary.id) : null;
	});
	expect(imported?.presenter_notes).toBe(notes);
	expect(imported?.presenter_duration_minutes).toBe(1);
});

test('presenter drafts recover and countdown survives view changes, pauses, and overtime', async ({
	desktop
}) => {
	const { page, serviceId } = desktop;
	await page.clock.install({ time: new Date('2026-11-07T11:59:00Z') });
	await page.getByRole('link', { name: 'Service Runner', exact: true }).click();
	await page.getByRole('button', { name: 'Presenter notes', exact: true }).click();
	await page
		.getByLabel('Markdown presenter notes', { exact: true })
		.fill('# Draft that must survive\n\nDo not lose this paragraph.');
	await page.getByLabel('Presentation duration (minutes)', { exact: true }).fill('3');
	await page.clock.pauseAt(new Date('2026-11-07T12:00:00Z'));
	await page.getByRole('button', { name: 'Start timer', exact: true }).click();
	await page.clock.fastForward(61_000);
	await expect(page.getByRole('timer')).toContainText('01:59');
	await page.getByRole('button', { name: 'Presenter notes', exact: true }).click();
	await page.clock.fastForward(10_000);
	await page.getByRole('button', { name: 'Presenter notes', exact: true }).click();
	await expect(page.getByRole('timer')).toContainText('01:49');
	await page.getByRole('button', { name: 'Pause timer', exact: true }).click();
	await page.clock.fastForward(30_000);
	await expect(page.getByRole('timer')).toContainText('01:49');
	await page.getByRole('button', { name: 'Start timer', exact: true }).click();
	await page.clock.fastForward(110_000);
	await expect(page.getByRole('timer')).toContainText('+00:01');
	await page.getByRole('button', { name: 'Reset timer', exact: true }).click();
	await expect(page.getByRole('timer')).toContainText('03:00');
	await page.getByRole('link', { name: 'Songs', exact: true }).click();
	await page.getByRole('link', { name: 'Service Runner', exact: true }).click();
	await page.getByRole('button', { name: 'Presenter notes', exact: true }).click();
	await expect(page.getByLabel('Markdown presenter notes', { exact: true })).toHaveValue(
		'# Draft that must survive\n\nDo not lose this paragraph.'
	);
	expect(
		(await page.evaluate((id) => window.electronAPI.db.services.get(id), serviceId))
			?.presenter_notes
	).toBe('');
});

test('timer alerts use saved thresholds and reject invalid settings', async ({
	desktop
}, testInfo) => {
	const { page } = desktop;
	await page.clock.install({ time: new Date('2026-11-07T11:59:00Z') });
	await page.getByRole('link', { name: 'Service Runner', exact: true }).click();
	await page.getByRole('button', { name: 'Presenter notes', exact: true }).click();
	await page.getByRole('button', { name: 'Timer settings', exact: true }).click();
	const amber = page.getByLabel('Amber at (minutes left)', { exact: true });
	const red = page.getByLabel('Red at (minutes left)', { exact: true });
	const save = page.getByRole('button', { name: 'Save timer settings', exact: true });
	await expect(amber).toHaveValue('5');
	await expect(red).toHaveValue('1');
	await amber.fill('2');
	await red.fill('2');
	await save.click();
	await expect(page.getByRole('alert')).toContainText('Amber must be earlier than red');
	await amber.fill('');
	await save.click();
	await expect(page.getByRole('alert')).toBeVisible();
	await amber.fill('3');
	await save.click();
	await expect(page.getByText('Timer settings saved', { exact: true })).toBeVisible();
	await page.getByLabel('Presentation duration (minutes)', { exact: true }).fill('4');
	await page.clock.pauseAt(new Date('2026-11-07T12:00:00Z'));
	await page.getByRole('button', { name: 'Start timer', exact: true }).click();
	const countdown = page.locator('.notes-countdown');
	await expect(countdown).toHaveClass(/normal/);
	await page.clock.fastForward(59_000);
	await expect(countdown).toHaveClass(/normal/);
	await page.clock.fastForward(1_000);
	await expect(page.getByRole('timer')).toHaveText('03:00');
	await expect(countdown).toHaveClass(/warning/);
	const amberColor = await page.getByRole('timer').evaluate((node) => getComputedStyle(node).color);
	await page.clock.fastForward(59_000);
	await expect(countdown).toHaveClass(/warning/);
	await page.clock.fastForward(1_000);
	await expect(page.getByRole('timer')).toHaveText('02:00');
	await expect(countdown).toHaveClass(/critical/);
	const redColor = await page.getByRole('timer').evaluate((node) => getComputedStyle(node).color);
	expect(redColor).not.toBe(amberColor);
	await red.fill('1');
	await save.click();
	await expect(countdown).toHaveClass(/warning/);
	await red.fill('2');
	await save.click();
	await expect(countdown).toHaveClass(/critical/);
	await expect(page.getByRole('timer')).toHaveText('02:00');
	await page.setViewportSize({ width: 1100, height: 800 });
	await page.screenshot({ path: testInfo.outputPath('timer-settings.png') });
	await page.clock.fastForward(121_000);
	await expect(page.getByRole('timer')).toHaveText('+00:01');
	await expect(countdown).toHaveClass(/critical/);
	await page.reload();
	await page.getByRole('button', { name: 'Presenter notes', exact: true }).click();
	await page.getByRole('button', { name: 'Timer settings', exact: true }).click();
	await expect(amber).toHaveValue('3');
	await expect(red).toHaveValue('2');
	await page.evaluate(async () => {
		const service = await window.electronAPI.db.services.create({ name: 'Another sermon' });
		localStorage.setItem('praisedeck:last-session', JSON.stringify({ serviceId: service.id }));
	});
	await page.reload();
	await page.getByRole('button', { name: 'Presenter notes', exact: true }).click();
	await page.getByRole('button', { name: 'Timer settings', exact: true }).click();
	await expect(amber).toHaveValue('3');
	await expect(red).toHaveValue('2');
});

test('style presets retain slide background fit, position, and overlay', async ({ desktop }) => {
	const preset = await desktop.page.evaluate(async () =>
		window.electronAPI.db.themes.create({
			name: 'Notice background',
			type: 'sermon',
			background_fit: 'contain',
			background_position: 'bottom',
			background_overlay_opacity: 55
		})
	);
	expect(preset).toMatchObject({
		background_fit: 'contain',
		background_position: 'bottom',
		background_overlay_opacity: 55
	});
});

test('creates a standalone slide and adds its latest edits without a group name', async ({
	desktop
}) => {
	const { page, serviceId } = desktop;
	await page.getByRole('link', { name: 'Service Runner', exact: true }).click();
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await page.getByRole('link', { name: 'New slide', exact: true }).click();
	await page.getByRole('button', { name: 'New slide', exact: true }).click();
	await expect(page.getByLabel('Group name', { exact: true })).toHaveCount(0);
	await page.getByLabel('Title', { exact: true }).fill('Prayer invitation');
	await page.getByLabel('Body', { exact: true }).fill('Join us on Wednesday');
	await page.getByRole('button', { name: 'Add to service', exact: true }).click();
	await expect
		.poll(async () =>
			page.evaluate(
				async (id) => (await window.electronAPI.db.services.get(id))?.items.length,
				serviceId
			)
		)
		.toBe(1);
	await page.getByLabel('Body', { exact: true }).fill('Join us on Thursday');
	await page.getByRole('button', { name: 'Add to service', exact: true }).click();
	await expect
		.poll(async () =>
			page.evaluate(
				async (id) => (await window.electronAPI.db.services.get(id))?.items.length,
				serviceId
			)
		)
		.toBe(2);
	const service = await page.evaluate((id) => window.electronAPI.db.services.get(id), serviceId);
	expect(service?.items.map((item) => item.snapshot_title)).toEqual([
		'Prayer invitation',
		'Prayer invitation'
	]);
	expect(JSON.parse(service!.items[0].custom_data!).slides[0].body).toContain('Wednesday');
	expect(JSON.parse(service!.items[1].custom_data!).slides[0].body).toContain('Thursday');
	await page.getByRole('link', { name: 'Service Runner', exact: true }).click();
	await expect(page.locator('.ds-service-row')).toHaveCount(2);
});

test('inserting a service item preserves a unique order and rolls back failed inserts', async ({
	desktop
}) => {
	const { page, serviceId } = desktop;
	const result = await page.evaluate(async (serviceId) => {
		const api = window.electronAPI;
		await api.db.serviceItems.add(serviceId, { item_type: 'slide_group', snapshot_title: 'First' });
		await api.db.serviceItems.add(serviceId, { item_type: 'slide_group', snapshot_title: 'Last' });
		await api.db.serviceItems.add(serviceId, {
			item_type: 'slide_group',
			snapshot_title: 'Middle',
			sequence_order: 1
		});
		const before = (await api.db.services.get(serviceId))!.items;
		let rejected = false;
		try {
			await api.db.serviceItems.add(serviceId, {
				item_type: 'song',
				library_song_id: 'missing-song',
				sequence_order: 1
			});
		} catch {
			rejected = true;
		}
		return { before, after: (await api.db.services.get(serviceId))!.items, rejected };
	}, serviceId);
	expect(result.before.map((item) => [item.snapshot_title, item.sequence_order])).toEqual([
		['First', 0],
		['Middle', 1],
		['Last', 2]
	]);
	expect(result.rejected).toBe(true);
	expect(result.after).toEqual(result.before);
});

test('a failed slide-group save preserves the last saved group and leaves no partial new group', async ({
	desktop
}) => {
	const { page, groupId, tmpDir } = desktop;
	const db = new DatabaseSync(path.join(tmpDir, 'slides.db'));
	try {
		db.exec(`
			CREATE TRIGGER reject_second_slide BEFORE INSERT ON slides
			WHEN NEW.body = 'Reject this slide'
			BEGIN SELECT RAISE(ABORT, 'Simulated slide save failure'); END;
		`);
	} finally {
		db.close();
	}

	const result = await page.evaluate(async (id) => {
		const groups = window.electronAPI.db.slideGroups;
		const before = await groups.list();
		const draft = {
			name: 'Unsaved title',
			slides: [{ body: 'First replacement slide' }, { body: 'Reject this slide' }]
		};
		const updateError = await groups.update(id, draft).catch((error) => String(error));
		const createError = await groups.create(draft).catch((error) => String(error));
		return { before, after: await groups.list(), updateError, createError };
	}, groupId);

	expect(result.updateError).toContain('Simulated slide save failure');
	expect(result.createError).toContain('Simulated slide save failure');
	expect(result.after).toEqual(result.before);

	await page.getByRole('link', { name: 'Slides', exact: true }).click();
	const group = page.getByRole('button', { name: /Weekly notices/ });
	await group.click();
	const body = page.getByRole('textbox', { name: 'Body', exact: true });
	const save = page.getByRole('button', { name: 'Save group', exact: true });
	await body.fill('Reject this slide');
	await save.click();
	await expect(page.getByText(/Simulated slide save failure/)).toBeVisible();
	await expect(body).toHaveValue('Reject this slide');
	await body.fill('Revised welcome');
	await save.click();
	await expect(page.getByText('Saved Weekly notices.')).toBeVisible();

	await page.reload();
	await group.click();
	await expect(body).toHaveValue('Revised welcome');
});

test('searches the library and inserts media after the selected service item', async ({
	desktop
}, testInfo) => {
	const { page, serviceId } = desktop;
	await page.getByRole('link', { name: 'Service Runner', exact: true }).click();
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(page.getByLabel('Search library', { exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Add group: Weekly notices', exact: true }).click();
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await page.getByRole('button', { name: 'Add slide: Closing notice', exact: true }).click();
	await page.locator('.ds-service-row').first().click();
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await page.getByLabel('Search library', { exact: true }).fill('interlude');
	await page.getByRole('button', { name: 'Media', exact: true }).click();
	await page.getByLabel('Insert position', { exact: true }).selectOption('after');
	await page.setViewportSize({ width: 1440, height: 1000 });
	await page.screenshot({ path: testInfo.outputPath('runner-add-desktop.png') });
	await page.setViewportSize({ width: 1100, height: 800 });
	await expect(
		page.getByRole('button', { name: 'Add media: interlude.png', exact: true })
	).toBeVisible();
	await page.screenshot({ path: testInfo.outputPath('runner-add-compact.png') });
	await page.getByRole('button', { name: 'Add media: interlude.png', exact: true }).click();
	const service = await page.evaluate((id) => window.electronAPI.db.services.get(id), serviceId);
	expect(service?.items.map((item) => item.snapshot_title)).toEqual([
		'Weekly notices',
		'interlude.png',
		'Closing notice'
	]);
	await page.reload();
	await expect(page.locator('.ds-service-row')).toHaveCount(3);
});

test('names and dates a service before opening the runner', async ({ desktop }) => {
	const { page } = desktop;
	await page.getByRole('button', { name: 'Create service', exact: true }).last().click();
	await expect(page.getByRole('textbox', { name: 'New service name', exact: true })).toBeVisible();
	await page
		.getByRole('textbox', { name: 'New service name', exact: true })
		.fill('Sunday evening worship');
	await page.getByLabel('New service date', { exact: true }).fill('2026-11-15');
	await page.getByRole('button', { name: 'Create and open service', exact: true }).click();
	await expect(page.getByText('Sunday evening worship', { exact: true }).first()).toBeVisible();
	expect(
		await page.evaluate(
			async () =>
				(await window.electronAPI.db.services.list()).find(
					(service) => service.name === 'Sunday evening worship'
				)?.date
		)
	).toBe('2026-11-15');
});

test('separates a service group into slides that can be arranged around media', async ({
	desktop
}) => {
	const { page, serviceId, groupId } = desktop;
	await page.getByRole('link', { name: 'Service Runner', exact: true }).click();
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await page.getByRole('button', { name: 'Add group: Weekly notices', exact: true }).click();
	await page.locator('.ds-service-row').first().click();
	await expect(page.getByRole('button', { name: 'Separate slides', exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Separate slides', exact: true }).click();
	await expect(page.locator('.ds-service-row')).toHaveCount(2);
	const service = await page.evaluate((id) => window.electronAPI.db.services.get(id), serviceId);
	expect(service?.items.map((item) => item.snapshot_title)).toEqual([
		'Opening notice',
		'Closing notice'
	]);
	expect(service?.items.map((item) => JSON.parse(item.custom_data!).slides.length)).toEqual([1, 1]);
	expect(
		(await page.evaluate((id) => window.electronAPI.db.slideGroups.get(id), groupId))?.slides
	).toHaveLength(2);
	await page.reload();
	await expect(page.locator('.ds-service-row')).toHaveCount(2);
});

test('runner adds individual group slides around media, or the whole group', async ({
	desktop
}) => {
	const { page, serviceId } = desktop;
	await page.getByRole('link', { name: 'Service Runner', exact: true }).click();
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await page.getByRole('button', { name: 'Add slide: Opening notice', exact: true }).click();
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await page.getByRole('button', { name: 'Media', exact: true }).click();
	await page.getByRole('button', { name: 'Add media: interlude.png', exact: true }).click();
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await page.getByRole('button', { name: 'Slides', exact: true }).click();
	await page.getByRole('button', { name: 'Add slide: Closing notice', exact: true }).click();
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await page.getByRole('button', { name: 'Add group: Weekly notices', exact: true }).click();
	await expect(page.locator('.ds-service-row')).toHaveCount(4);
	const service = await page.evaluate((id) => window.electronAPI.db.services.get(id), serviceId);
	expect(service?.items.map((item) => item.snapshot_title)).toEqual([
		'Opening notice',
		'interlude.png',
		'Closing notice',
		'Weekly notices'
	]);
	const first = JSON.parse(service!.items[0].custom_data!).slides;
	const last = JSON.parse(service!.items[3].custom_data!).slides;
	expect(first).toHaveLength(1);
	expect(first[0].theme.font_size).toBe('3.5rem');
	expect(last).toHaveLength(2);
	await page.reload();
	await expect(page.locator('.ds-service-row')).toHaveCount(4);
	await page.locator('.ds-service-row').first().click();
	await expect(page.getByText('Welcome everyone', { exact: false }).first()).toBeVisible();
});

test('deletes a group from the library while preserving service snapshots', async ({ desktop }) => {
	const { page, serviceId, groupId } = desktop;
	await page.getByRole('link', { name: 'Slides', exact: true }).click();
	await page
		.locator('[data-editor-library]')
		.getByRole('button', { name: /Weekly notices/ })
		.click();
	await page.getByRole('button', { name: 'Add selected slide to service', exact: true }).click();
	await expect
		.poll(async () =>
			page.evaluate(
				async (id) => (await window.electronAPI.db.services.get(id))?.items.length,
				serviceId
			)
		)
		.toBe(1);
	await page.getByRole('button', { name: 'Delete group', exact: true }).click();
	await page.getByRole('button', { name: 'Cancel delete', exact: true }).click();
	expect(
		await page.evaluate((id) => window.electronAPI.db.slideGroups.get(id), groupId)
	).not.toBeNull();
	await page.getByRole('button', { name: 'Delete group', exact: true }).click();
	await page.getByRole('button', { name: 'Confirm delete', exact: true }).click();
	await expect(
		page.locator('[data-editor-library]').getByRole('button', { name: /Weekly notices/ })
	).toHaveCount(0);
	expect(
		await page.evaluate((id) => window.electronAPI.db.slideGroups.get(id), groupId)
	).toBeNull();
	const service = await page.evaluate((id) => window.electronAPI.db.services.get(id), serviceId);
	expect(JSON.parse(service!.items[0].custom_data!).slides[0].body).toContain('Welcome everyone');
	await page.getByRole('link', { name: 'Service Runner', exact: true }).click();
	await expect(page.locator('.ds-service-row')).toHaveCount(1);
	await page.locator('.ds-service-row').first().click();
	await expect(page.getByText('Welcome everyone', { exact: false }).first()).toBeVisible();
});
