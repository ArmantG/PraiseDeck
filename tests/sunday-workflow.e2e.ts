import { _electron as electron, expect, test } from '@playwright/test';
import electronPath from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('operator can build a service and send it live', async () => {
	const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'church-presentation-e2e-'));
	const dbPath = path.join(tmpDir, 'workflow.db');
	const mediaPath = path.join(tmpDir, 'welcome.png');
	const biblePath = path.join(tmpDir, 'opensong.xml');
	fs.writeFileSync(
		mediaPath,
		Buffer.from(
			'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==',
			'base64'
		)
	);
	fs.writeFileSync(
		biblePath,
		`<?xml version="1.0" encoding="UTF-8"?>
		<bible n="World English Bible">
			<b n="John">
				<c n="3">
					<v n="16">For God so loved the world.</v>
					<v n="17">For God did not send his Son.</v>
				</c>
			</b>
		</bible>`
	);
	const app = await electron.launch({
		executablePath: electronPath as unknown as string,
		args: ['electron/dist/main.js', `--user-data-dir=${path.join(tmpDir, 'profile')}`],
		cwd: process.cwd(),
		env: {
			...process.env,
			CHURCH_PRESENTATION_DB_PATH: dbPath,
			CHURCH_PRESENTATION_FORCE_PACKAGED_RUNTIME: '1',
			PRAISEDECK_SKIP_BUNDLED_BIBLE: '1',
			ELECTRON_DISABLE_SECURITY_WARNINGS: 'true'
		}
	});

	try {
		const page = await app.firstWindow();
		await page.waitForLoadState('domcontentloaded');
		await page.waitForFunction(() => Boolean(window.electronAPI));

		const result = await page.evaluate(
			async ({ mediaPath, biblePath }) => {
				const api = window.electronAPI;
				const song = await api.db.songs.create({
					title: 'Sunday Smoke Song',
					author: 'Workflow Test',
					sections: [
						{
							section_type: 'verse',
							section_label: 'Verse 1',
							sequence_order: 0,
							lyrics: 'Line one\nLine two'
						}
					],
					raw_lyrics: 'Line one\nLine two'
				});
				const service = await api.db.services.create({
					name: 'Sunday Smoke Service',
					date: '2026-06-29'
				});
				await api.db.serviceItems.add(service.id, {
					item_type: 'song',
					library_song_id: song.id,
					snapshot_title: song.title,
					snapshot_data: JSON.stringify({ title: song.title, sections: song.sections })
				});
				const media = await api.db.media.add(mediaPath);
				await api.db.serviceItems.add(service.id, {
					item_type: media.media_type,
					snapshot_title: media.name,
					custom_data: JSON.stringify({ filePath: media.file_path, mediaId: media.id })
				});
				const bibleImport = await api.db.bibles.importXml(biblePath);
				const scripture = await api.db.bibles.searchReference(bibleImport.bible.id, 'John 3');
				await api.db.serviceItems.add(service.id, {
					item_type: 'bible',
					snapshot_title: scripture.reference,
					custom_data: JSON.stringify({
						bibleId: scripture.bible.id,
						reference: scripture.reference,
						slides: scripture.slides
					})
				});
				const loaded = await api.db.services.get(service.id);
				await api.output.openWindow();
				await api.output.goLive({ type: 'text', title: song.title, body: 'Line one\nLine two' });
				const live = await api.output.getState();
				await api.output.setMode('blank');
				const blank = await api.output.getState();
				await api.output.setMode('hidden');
				const hidden = await api.output.getState();
				const readiness = await api.ops.preflight(service.id);

				return {
					serviceName: loaded?.name,
					itemCount: loaded?.items.length ?? 0,
					liveWindowOpen: live.liveWindowOpen,
					liveMode: live.mode,
					blankMode: blank.mode,
					hiddenMode: hidden.mode,
					mediaName: media.name,
					bibleName: bibleImport.bible.name,
					scriptureReference: scripture.reference,
					scriptureVerseCount: scripture.verses.length,
					readinessStatus: readiness.overallStatus,
					checkIds: readiness.checks.map((check) => check.id)
				};
			},
			{ mediaPath, biblePath }
		);

		expect(result.serviceName).toBe('Sunday Smoke Service');
		expect(result.itemCount).toBe(3);
		expect(result.liveWindowOpen).toBe(true);
		expect(result.liveMode).toBe('live');
		expect(result.blankMode).toBe('blank');
		expect(result.hiddenMode).toBe('hidden');
		expect(result.mediaName).toBe('welcome.png');
		expect(result.bibleName).toBe('World English Bible');
		expect(result.scriptureReference).toBe('John 3');
		expect(result.scriptureVerseCount).toBe(2);
		expect(result.readinessStatus).not.toBe('fail');
		expect(result.checkIds).toEqual(
			expect.arrayContaining([
				'output-window',
				'service',
				'service-items',
				'content-integrity',
				'slide-readability'
			])
		);
	} finally {
		await app.close();
		fs.rmSync(tmpDir, { recursive: true, force: true });
	}
});
