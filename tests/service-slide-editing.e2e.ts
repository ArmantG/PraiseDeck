import {
	_electron as electron,
	expect,
	test as base,
	type ElectronApplication,
	type Page
} from '@playwright/test';
import electronPath from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const test = base.extend<{
	desktop: {
		app: ElectronApplication;
		page: Page;
		serviceId: string;
		bibleId: string;
		bibleItemId: string;
		groupId: string;
		groupItemId: string;
	};
}>({
	// Electron owns this fixture rather than Playwright's browser fixture.
	// eslint-disable-next-line no-empty-pattern
	desktop: async ({}, use) => {
		const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'praisedeck-service-slide-edit-'));
		const biblePath = path.join(tmpDir, 'scripture.xml');
		fs.writeFileSync(
			biblePath,
			`<bible n="World English Bible"><b n="John"><c n="3">
			<v n="16">For God so loved the world.</v>
			<v n="17">For God did not send his Son.</v>
			</c></b></bible>`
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
				CHURCH_PRESENTATION_DB_PATH: path.join(tmpDir, 'service.db'),
				CHURCH_PRESENTATION_FORCE_PACKAGED_RUNTIME: '1',
				PRAISEDECK_SKIP_BUNDLED_BIBLE: '1',
				ELECTRON_DISABLE_SECURITY_WARNINGS: 'true'
			}
		});
		try {
			const page = await app.firstWindow();
			await page.waitForFunction(() => Boolean(window.electronAPI));
			const ids = await page.evaluate(async (biblePath) => {
				const api = window.electronAPI;
				const service = await api.db.services.create({ name: 'Sermon slide editing' });
				const imported = await api.db.bibles.importXml(biblePath);
				const passage = await api.db.bibles.searchReference(imported.bible.id, 'John 3:16-17');
				const theme = (await api.db.themes.list()).find((entry) => entry.type === 'bible')!;
				const bibleItem = await api.db.serviceItems.add(service.id, {
					item_type: 'bible',
					snapshot_title: 'John 3:16–17',
					custom_data: JSON.stringify({
						bibleId: imported.bible.id,
						reference: passage.reference,
						translation: imported.bible.abbreviation,
						slides: passage.verses.map((verse) => ({
							type: 'bible',
							title: `John 3:${verse.verse}`,
							reference: `John 3:${verse.verse}`,
							translation: imported.bible.abbreviation,
							body: `${verse.verse} ${verse.text}`,
							theme: { ...theme, padding: '64px 112px' }
						}))
					})
				});
				const group = await api.db.slideGroups.create({
					name: 'Library sermon point',
					slides: [{ title: 'The sermon point', body: 'Original sermon point' }]
				});
				const groupItem = await api.db.serviceItems.add(service.id, {
					item_type: 'slide_group',
					snapshot_title: 'The sermon point',
					custom_data: JSON.stringify({
						slideGroupId: group.id,
						slides: [
							{
								type: 'text',
								title: 'The sermon point',
								body: 'Original sermon point'
							}
						]
					})
				});
				localStorage.setItem(
					'praisedeck:last-session',
					JSON.stringify({ serviceId: service.id, selectedSlideIndex: 0, liveSlideIndex: 0 })
				);
				return {
					serviceId: service.id,
					bibleId: imported.bible.id,
					bibleItemId: bibleItem.id,
					groupId: group.id,
					groupItemId: groupItem.id
				};
			}, biblePath);
			await page.reload();
			await page.getByRole('link', { name: 'Service Runner', exact: true }).click();
			await use({ app, page, ...ids });
		} finally {
			await app.close();
			fs.rmSync(tmpDir, { recursive: true, force: true });
		}
	}
});

test('runner shortcuts protect live output and can be turned off', async ({ desktop }) => {
	const { app, page } = desktop;
	const opened = app.waitForEvent('window');
	await page.getByRole('button', { name: 'Open output', exact: true }).click();
	await opened;
	await page.getByRole('button', { name: 'Go Live', exact: true }).click();
	const mode = () => page.evaluate(() => window.electronAPI.output.getState().then((s) => s.mode));
	await expect.poll(mode).toBe('live');

	await page.keyboard.press('Control+f');
	await expect.poll(mode).toBe('live');

	const shortcuts = page.getByRole('button', { name: 'Shortcuts', exact: true });
	await shortcuts.click();
	const dialog = page.getByRole('dialog', { name: 'Service runner shortcuts' });
	await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
	await page.keyboard.press('b');
	await expect.poll(mode).toBe('live');
	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
	await expect(shortcuts).toBeFocused();

	await page.keyboard.press('b');
	await expect.poll(mode).toBe('blank');
	await shortcuts.click();
	await dialog.getByRole('checkbox', { name: 'Enable single-key shortcuts' }).uncheck();
	await page.keyboard.press('Escape');
	await page.getByRole('button', { name: 'Go Live', exact: true }).click();
	await page.reload();
	await expect(shortcuts).toBeVisible();
	await page.keyboard.press('b');
	await expect.poll(mode).toBe('live');
	await page.keyboard.press('ArrowRight');
	await expect
		.poll(() =>
			page.evaluate(() =>
				window.electronAPI.output.getState().then((state) => state.currentSlide?.reference)
			)
		)
		.toBe('John 3:17');
	await shortcuts.click();
	await expect(
		dialog.getByRole('checkbox', { name: 'Enable single-key shortcuts' })
	).not.toBeChecked();
});

test('edits an existing Scripture slide without changing its Bible or adjacent slides', async ({
	desktop
}) => {
	const { page, serviceId, bibleId, bibleItemId } = desktop;
	const original = await page.evaluate((id) => window.electronAPI.db.services.get(id), serviceId);
	const originalData = JSON.parse(original!.items[0].custom_data!);
	await expect(page.getByRole('button', { name: 'Edit slide', exact: true })).toBeVisible({
		timeout: 3000
	});
	await page.getByRole('button', { name: 'Edit slide', exact: true }).click();
	await page.getByLabel('Slide title', { exact: true }).fill('John 3:16 selection');
	await page
		.getByLabel('Slide text', { exact: true })
		.fill('16 A service-specific Scripture excerpt.');
	await page.getByLabel('Scripture reference', { exact: true }).fill('John 3:16 (excerpt)');
	await page.getByLabel('Translation', { exact: true }).fill('WEB excerpt');
	await page.getByText('Appearance', { exact: true }).click();
	const size = page.getByLabel('Font size (rem)', { exact: true });
	await size.fill('4.25');
	await size.press('Tab');
	await page.getByRole('button', { name: 'Save slide', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Edit slide', exact: true })).toBeVisible();

	const saved = await page.evaluate((id) => window.electronAPI.db.services.get(id), serviceId);
	const savedData = JSON.parse(saved!.items[0].custom_data!);
	expect(savedData.bibleId).toBe(bibleId);
	expect(savedData.slides[0]).toMatchObject({
		title: 'John 3:16 selection',
		body: '16 A service-specific Scripture excerpt.',
		reference: 'John 3:16 (excerpt)',
		translation: 'WEB excerpt',
		theme: { font_size: '4.25rem', padding: '64px 112px' }
	});
	expect(savedData.slides[1]).toEqual(originalData.slides[1]);
	const source = await page.evaluate(
		(id) => window.electronAPI.db.bibles.searchReference(id, 'John 3:16-17'),
		bibleId
	);
	expect(source.verses.map((verse) => verse.text)).toEqual([
		'For God so loved the world.',
		'For God did not send his Son.'
	]);

	await page.reload();
	await page.getByRole('button', { name: 'Edit slide', exact: true }).click();
	await expect(page.getByLabel('Slide text', { exact: true })).toHaveValue(
		'16 A service-specific Scripture excerpt.'
	);
	await expect(page.getByLabel('Scripture reference', { exact: true })).toHaveValue(
		'John 3:16 (excerpt)'
	);
	await page.getByLabel('Slide text', { exact: true }).fill('Do not save this draft.');
	await page.getByRole('button', { name: 'Cancel', exact: true }).click();
	const canceled = await page.evaluate((id) => window.electronAPI.db.services.get(id), serviceId);
	expect(JSON.parse(canceled!.items[0].custom_data!).slides[0].body).toBe(
		'16 A service-specific Scripture excerpt.'
	);

	await page.getByRole('button', { name: 'Edit slide', exact: true }).click();
	await page.getByLabel('Slide text', { exact: true }).fill('Keep this draft after a failed save.');
	await page.evaluate((id) => window.electronAPI.db.serviceItems.delete(id), bibleItemId);
	await page.getByRole('button', { name: 'Save slide', exact: true }).click();
	await expect(page.getByRole('alert')).toBeVisible();
	await expect(page.getByLabel('Slide text', { exact: true })).toHaveValue(
		'Keep this draft after a failed save.'
	);
});

test('saves a custom service slide as a cue while its original stays live', async ({ desktop }) => {
	const { app, page, serviceId, groupId } = desktop;
	await page.locator('.ds-service-row').filter({ hasText: 'The sermon point' }).click();
	const opened = app.waitForEvent('window');
	await page.getByRole('button', { name: 'Open output', exact: true }).click();
	const live = await opened;
	await page.getByRole('button', { name: 'Go Live', exact: true }).click();
	await expect(live.locator('.slide-output-copy-text')).toHaveText('Original sermon point');
	await expect(page.getByRole('button', { name: 'Edit slide', exact: true })).toBeVisible({
		timeout: 3000
	});
	await page.getByRole('button', { name: 'Edit slide', exact: true }).click();
	await page.getByLabel('Slide text', { exact: true }).fill('The revised sermon point');
	await page.getByRole('button', { name: 'Save slide', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Edit slide', exact: true })).toBeVisible();
	const saved = await page.evaluate((id) => window.electronAPI.db.services.get(id), serviceId);
	expect(JSON.parse(saved!.items[1].custom_data!).slides[0].body).toBe('The revised sermon point');
	const source = await page.evaluate((id) => window.electronAPI.db.slideGroups.get(id), groupId);
	expect(source?.slides[0].body).toBe('Original sermon point');
	await expect(live.locator('.slide-output-copy-text')).toHaveText('Original sermon point');
	await expect(page.locator('.ds-preview-frame.is-live .slide-output-copy-text')).toHaveText(
		'Original sermon point'
	);
	await page.getByRole('button', { name: 'Go Live', exact: true }).click();
	await expect(live.locator('.slide-output-copy-text')).toHaveText('The revised sermon point');
	await expect(page.locator('.ds-preview-frame.is-live .slide-output-copy-text')).toHaveText(
		'The revised sermon point'
	);
});

test('applies appearance to a Scripture item while guarding the open draft', async ({
	desktop
}) => {
	const { page, serviceId, bibleId } = desktop;
	const original = await page.evaluate((id) => window.electronAPI.db.services.get(id), serviceId);
	const originalData = JSON.parse(original!.items[0].custom_data!);
	await page.getByRole('button', { name: 'Edit slide', exact: true }).click();
	await page.getByLabel('Slide text', { exact: true }).fill('Draft survives blocked navigation.');
	for (const name of ['Remove', 'Duplicate', 'Add']) {
		await expect(page.getByRole('button', { name, exact: true })).toBeDisabled();
	}
	await page.getByRole('link', { name: 'Home', exact: true }).click();
	await expect(page).toHaveURL(/\/runner$/);
	await expect(page.getByLabel('Slide text', { exact: true })).toHaveValue(
		'Draft survives blocked navigation.'
	);
	await page.getByLabel('Slide text', { exact: true }).fill(originalData.slides[0].body);
	await page.getByText('Appearance', { exact: true }).click();
	const size = page.getByLabel('Font size (rem)', { exact: true });
	const alignment = page.getByRole('radiogroup', { name: 'Text alignment' });
	const alignCenter = alignment.getByRole('radio', { name: 'Center', exact: true });
	const alignLeft = alignment.getByRole('radio', { name: 'Left', exact: true });
	await size.fill('4.5');
	await size.press('Tab');
	await expect(page.getByRole('combobox', { name: 'Size preset', exact: true })).toHaveValue(
		'4.5rem'
	);
	await expect(alignCenter).toBeChecked();
	await alignCenter.focus();
	await page.keyboard.press('ArrowLeft');
	await expect(alignLeft).toBeFocused();
	await expect(alignLeft).toBeChecked();
	await page.getByLabel('Text color', { exact: true }).fill('#241c18');
	await page.getByLabel('Apply appearance to all slides in this item', { exact: true }).check();
	await page.getByRole('button', { name: 'Save slide', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Edit slide', exact: true })).toBeVisible();

	const saved = await page.evaluate((id) => window.electronAPI.db.services.get(id), serviceId);
	const savedData = JSON.parse(saved!.items[0].custom_data!);
	expect(savedData.slides[0].theme).toMatchObject({
		font_size: '4.5rem',
		text_align: 'left',
		text_color: '#241c18',
		padding: '64px 112px'
	});
	expect(savedData.slides[1].theme).toEqual(savedData.slides[0].theme);
	for (let index = 0; index < originalData.slides.length; index++) {
		expect({ ...savedData.slides[index], theme: originalData.slides[index].theme }).toEqual(
			originalData.slides[index]
		);
	}
	const source = await page.evaluate(
		(id) => window.electronAPI.db.bibles.searchReference(id, 'John 3:16-17'),
		bibleId
	);
	expect(source.verses.map((verse) => verse.text)).toEqual([
		'For God so loved the world.',
		'For God did not send his Son.'
	]);

	await page.reload();
	await page.getByRole('button', { name: 'Edit slide', exact: true }).click();
	await page.getByText('Appearance', { exact: true }).click();
	await expect(page.getByLabel('Font size (rem)', { exact: true })).toHaveValue('4.5');
	await expect(alignLeft).toBeChecked();
	await expect(page.getByLabel('Text color', { exact: true })).toHaveValue('#241c18');
});
