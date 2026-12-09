import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import fs from 'node:fs';
import JSZip from 'jszip';
import { validatedServiceBundle } from './validation';
import { Readable } from 'node:stream';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { describe, expect, test, vi } from 'vitest';
import type { ServiceBundle } from '../../../src/lib/types';
import {
	readServiceBundleArchive,
	rewriteServiceBundleAssetPaths,
	writeServiceBundleArchive
} from './service-bundle-archive';

function sampleBundle(paths: {
	media: string;
	subtitle: string;
	background: string;
}): ServiceBundle {
	return {
		version: 1,
		exportedAt: 1_234,
		service: {
			id: 'service-1',
			name: 'Sunday Service',
			presenter_notes: '# Private sermon notes\n\n**Remember to pray.**',
			presenter_duration_minutes: 25,
			date: '2026-06-29',
			is_template: 0,
			is_archived: 0,
			created_at: 1,
			updated_at: 1,
			items: [
				{
					id: 'item-media',
					service_id: 'service-1',
					sequence_order: 0,
					item_type: 'video',
					library_song_id: null,
					snapshot_title: 'Welcome Video',
					snapshot_data: null,
					custom_data: JSON.stringify({
						mediaId: 'media-1',
						filePath: paths.media,
						subtitlePath: paths.subtitle,
						subtitleSourcePath: paths.subtitle
					}),
					theme_id: null,
					created_at: 1
				},
				{
					id: 'item-slides',
					service_id: 'service-1',
					sequence_order: 1,
					item_type: 'slide_group',
					library_song_id: null,
					snapshot_title: 'Announcements',
					snapshot_data: null,
					custom_data: JSON.stringify({
						slides: [
							{
								type: 'text',
								body: 'Welcome',
								theme: { background_image_path: paths.background }
							}
						]
					}),
					theme_id: null,
					created_at: 1
				}
			]
		},
		songs: [],
		media: [
			{
				id: 'media-1',
				name: 'welcome.mp4',
				file_path: paths.media,
				media_type: 'video',
				subtitle_path: paths.subtitle,
				subtitle_source_path: paths.subtitle,
				subtitle_offset_ms: 125,
				subtitle_position: 'bottom',
				video_fit: 'contain',
				mime_type: 'video/mp4',
				width: null,
				height: null,
				duration: null,
				file_size: 10,
				file_hash: null,
				last_verified_at: 1,
				created_at: 1
			}
		],
		bibles: [],
		slideGroups: [
			{
				id: 'group-1',
				name: 'Announcements',
				created_at: 1,
				updated_at: 1,
				slides: [
					{
						id: 'slide-1',
						group_id: 'group-1',
						sequence_order: 0,
						layout: 'body',
						title: 'Welcome',
						body: 'Welcome',
						background_color: null,
						background_image_path: paths.background,
						background_fit: 'cover',
						background_position: 'center',
						background_overlay_opacity: 42,
						text_color: null,
						font_family: null,
						font_size: null,
						text_align: null,
						padding: null,
						theme_id: null
					}
				]
			}
		]
	};
}

describe('service bundle archives', () => {
	test.each([
		{ maxArchiveBytes: 8 },
		{ maxManifestBytes: 8 },
		{ maxEntries: 1 },
		{ maxExpandedBytes: 8 }
	])('rejects a bundle exceeding %j before extracting files', async (limits) => {
		const dir = mkdtempSync(join(tmpdir(), 'praisedeck-limits-'));
		const zip = new JSZip();
		zip.file(
			'service.json',
			JSON.stringify(sampleBundle({ media: '', subtitle: '', background: '' }))
		);
		zip.file('assets/video.mp4', 'oversized-content');
		const archive = join(dir, 'service.zip');
		writeFileSync(archive, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
		const destination = join(dir, 'extracted');
		await expect(readServiceBundleArchive(archive, destination, limits)).rejects.toThrow(
			/limit|exceed|large/i
		);
		expect(existsSync(destination) ? readdirSync(destination) : []).toEqual([]);
	});

	test('imports without buffering the compressed ZIP with readFile', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'praisedeck-read-stream-'));
		const archive = join(dir, 'service.zip');
		await writeServiceBundleArchive(
			archive,
			sampleBundle({ media: '', subtitle: '', background: '' })
		);
		const read = vi
			.spyOn(fs.promises, 'readFile')
			.mockRejectedValue(new Error('Whole-file read forbidden'));
		try {
			const imported = await readServiceBundleArchive(archive, join(dir, 'extracted'));
			expect(imported.service.name).toBe('Sunday Service');
			expect(imported.service.presenter_notes).toBe(
				'# Private sermon notes\n\n**Remember to pray.**'
			);
			expect(imported.service.presenter_duration_minutes).toBe(25);
		} finally {
			read.mockRestore();
		}
	});

	test('a failed media stream leaves an existing export intact and removes the partial ZIP', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'praisedeck-failed-export-'));
		const media = join(dir, 'video.mp4');
		const archive = join(dir, 'existing.zip');
		writeFileSync(media, 'media');
		writeFileSync(archive, 'keep this export');
		const read = vi.spyOn(fs, 'createReadStream').mockImplementation(
			() =>
				Readable.from(
					(async function* () {
						yield Buffer.from('partial');
						throw new Error('Read failed');
					})()
				) as fs.ReadStream
		);
		try {
			await expect(
				writeServiceBundleArchive(archive, sampleBundle({ media, subtitle: '', background: '' }))
			).rejects.toThrow('Read failed');
			expect(readFileSync(archive, 'utf8')).toBe('keep this export');
			expect(readdirSync(dir).filter((file) => file.endsWith('.tmp'))).toEqual([]);
		} finally {
			read.mockRestore();
		}
	});

	test('streams media without synchronously reading entire files', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'praisedeck-stream-'));
		const media = join(dir, 'video.mp4');
		writeFileSync(media, Buffer.alloc(4 * 1024 * 1024, 7));
		const read = vi.spyOn(fs, 'readFileSync');
		try {
			await writeServiceBundleArchive(
				join(dir, 'export.zip'),
				sampleBundle({ media, subtitle: '', background: '' })
			);
			expect(read.mock.calls.some(([file]) => file === media)).toBe(false);
		} finally {
			read.mockRestore();
		}
	});

	test('rejects a malformed manifest before extracting assets', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'praisedeck-invalid-'));
		const zip = new JSZip();
		zip.file('service.json', JSON.stringify({ version: 1 }));
		zip.file('assets/unused.mp4', 'unwanted');
		const archive = join(dir, 'invalid.zip');
		writeFileSync(archive, await zip.generateAsync({ type: 'nodebuffer' }));
		const destination = join(dir, 'extracted');
		await expect(readServiceBundleArchive(archive, destination)).rejects.toThrow();
		expect(existsSync(destination) ? readdirSync(destination) : []).toEqual([]);
	});

	test('round-trips media, subtitles, and slide backgrounds through extracted app-owned files', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'praisedeck-archive-'));
		const mediaPath = join(dir, 'welcome.mp4');
		const subtitlePath = join(dir, 'captions.vtt');
		const backgroundPath = join(dir, 'background.png');
		writeFileSync(mediaPath, 'video-data');
		writeFileSync(subtitlePath, 'WEBVTT\n\n00:00.000 --> 00:01.000\nWelcome');
		writeFileSync(backgroundPath, 'image-data');

		const archivePath = join(dir, 'service.praisedeck-service');
		await writeServiceBundleArchive(
			archivePath,
			sampleBundle({ media: mediaPath, subtitle: subtitlePath, background: backgroundPath })
		);
		const imported = await readServiceBundleArchive(archivePath, join(dir, 'imported-assets'));

		expect(imported.media[0]?.file_path).not.toBe(mediaPath);
		expect(imported.media[0]?.subtitle_source_path).not.toBe(subtitlePath);
		expect(imported.slideGroups[0]?.slides[0]?.background_image_path).not.toBe(backgroundPath);
		expect(basename(imported.media[0]?.file_path ?? '')).toMatch(/welcome.*\.mp4$/);
		expect(readFileSync(imported.media[0]?.file_path ?? '', 'utf8')).toBe('video-data');
		expect(existsSync(imported.media[0]?.subtitle_source_path ?? '')).toBe(true);

		const mediaData = JSON.parse(imported.service.items[0]?.custom_data ?? '{}') as {
			filePath?: string;
			subtitlePath?: string;
			subtitleSourcePath?: string;
		};
		const slideData = JSON.parse(imported.service.items[1]?.custom_data ?? '{}') as {
			slides?: { theme?: { background_image_path?: string } }[];
		};
		expect(mediaData.filePath).toBe(imported.media[0]?.file_path);
		expect(mediaData.subtitlePath).toBe(imported.media[0]?.subtitle_source_path);
		expect(mediaData.subtitleSourcePath).toBe(imported.media[0]?.subtitle_source_path);
		expect(slideData.slides?.[0]?.theme?.background_image_path).toBe(
			imported.slideGroups[0]?.slides[0]?.background_image_path
		);
	});

	test('can mark a legacy JSON service bundle as requiring relink', () => {
		const dir = mkdtempSync(join(tmpdir(), 'praisedeck-legacy-'));
		const mediaPath = join(dir, 'legacy.mp4');
		const bundle = sampleBundle({
			media: mediaPath,
			subtitle: join(dir, 'legacy.vtt'),
			background: join(dir, 'legacy.png')
		});

		const rewritten = rewriteServiceBundleAssetPaths(bundle, new Map(), { requireRelink: true });
		expect(() => validatedServiceBundle(rewritten)).not.toThrow();

		expect(rewritten.media[0]?.file_path).toBe('');
		expect(rewritten.media[0]?.subtitle_path).toBeNull();
		expect(rewritten.media[0]?.subtitle_source_path).toBeNull();
		const mediaData = JSON.parse(rewritten.service.items[0]?.custom_data ?? '{}') as {
			filePath?: string;
			subtitlePath?: string | null;
		};
		expect(mediaData.filePath).toBe('');
		expect(mediaData.subtitlePath).toBeNull();
	});
});
