import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { convertSrtToVtt, normalizeSubtitleFile } from './subtitles';

describe('convertSrtToVtt', () => {
	test('preserves numeric dialogue and converts minute-only timestamps', () => {
		expect(convertSrtToVtt('1\n00:01,500 --> 00:03,000\n100\n\n200')).toBe(
			'WEBVTT\n\n00:01.500 --> 00:03.000\n100\n\n200\n'
		);
	});

	test('converts numbered SRT cues to WebVTT cues', () => {
		const vtt = convertSrtToVtt(
			`1\r\n00:00:01,500 --> 00:00:03,000\r\nFirst line\r\n\r\n2\r\n00:00:04,000 --> 00:00:05,250\r\nSecond line\r\n`
		);

		expect(vtt).toBe(
			'WEBVTT\n\n00:00:01.500 --> 00:00:03.000\nFirst line\n\n00:00:04.000 --> 00:00:05.250\nSecond line\n'
		);
	});
});

describe('normalizeSubtitleFile', () => {
	test('keeps WebVTT files as playback files', () => {
		const dir = mkdtempSync(join(tmpdir(), 'church-subtitles-'));
		const filePath = join(dir, 'captions.vtt');
		writeFileSync(filePath, 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nText\n');

		expect(normalizeSubtitleFile(filePath, dir)).toEqual({
			playbackPath: filePath,
			sourcePath: filePath,
			converted: false
		});
	});

	test('converts SRT files to cached WebVTT playback files', () => {
		const dir = mkdtempSync(join(tmpdir(), 'church-subtitles-'));
		const filePath = join(dir, 'captions.srt');
		writeFileSync(filePath, '1\n00:00:01,000 --> 00:00:02,000\nText\n');

		const normalized = normalizeSubtitleFile(filePath, dir);

		expect(normalized.sourcePath).toBe(filePath);
		expect(dirname(normalized.playbackPath)).toBe(join(dir, 'subtitles'));
		expect(basename(normalized.playbackPath)).toMatch(/^captions-[a-f0-9]{12}\.vtt$/);
		expect(normalized.converted).toBe(true);
		expect(readFileSync(normalized.playbackPath, 'utf8')).toBe(
			'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nText\n'
		);
	});
});
