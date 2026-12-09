import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface NormalizedSubtitleFile {
	playbackPath: string;
	sourcePath: string;
	converted: boolean;
}

function stripBom(value: string): string {
	return value.replace(/^\uFEFF/, '');
}

function normalizeSrtTimestamps(value: string): string {
	return value.replace(
		/^([ \t]*(?:\d{2,}:)?\d{2}:\d{2}),(\d{3})[ \t]*-->[ \t]*((?:\d{2,}:)?\d{2}:\d{2}),(\d{3})/gm,
		'$1.$2 --> $3.$4'
	);
}

function normalizeLineEndings(value: string): string {
	return value.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function removeCueNumbers(value: string): string {
	return value
		.split(/\n(?:[ \t]*\n)+/)
		.map((block) =>
			block.trim().replace(/^\d+[ \t]*\n(?=[ \t]*(?:\d{2,}:)?\d{2}:\d{2}[.,]\d{3}[ \t]*-->)/, '')
		)
		.filter(Boolean)
		.join('\n\n');
}

export function convertSrtToVtt(srt: string): string {
	const body = removeCueNumbers(normalizeSrtTimestamps(normalizeLineEndings(stripBom(srt))));
	return `WEBVTT\n\n${body.trim()}\n`;
}

function subtitleOutputPath(sourcePath: string, sourceText: string, userDataPath: string): string {
	const baseName = path.basename(sourcePath, path.extname(sourcePath)).replace(/[^\w.-]+/g, '-');
	const hash = crypto.createHash('sha256').update(sourceText).digest('hex').slice(0, 12);
	return path.join(userDataPath, 'subtitles', `${baseName || 'subtitle'}-${hash}.vtt`);
}

export function normalizeSubtitleFile(
	sourcePath: string,
	userDataPath: string
): NormalizedSubtitleFile {
	const ext = path.extname(sourcePath).toLowerCase();
	const stat = fs.statSync(sourcePath);
	if (!stat.isFile()) throw new Error('Choose a subtitle file.');
	if (stat.size > 16 * 1024 * 1024) {
		throw new Error('Subtitle files must be 16 MB or smaller.');
	}
	if (ext === '.vtt') {
		return { playbackPath: sourcePath, sourcePath, converted: false };
	}
	if (ext !== '.srt') {
		throw new Error('Unsupported subtitle file. Choose a WebVTT (.vtt) or SRT (.srt) file.');
	}

	const sourceText = fs.readFileSync(sourcePath, 'utf8');
	const playbackPath = subtitleOutputPath(sourcePath, sourceText, userDataPath);
	fs.mkdirSync(path.dirname(playbackPath), { recursive: true });
	fs.writeFileSync(playbackPath, convertSrtToVtt(sourceText), 'utf8');
	return { playbackPath, sourcePath, converted: true };
}
