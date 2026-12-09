import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import JSZip from 'jszip';
import { validatedServiceBundle } from './validation';
import {
	ARCHIVE_LIMITS,
	openBoundedArchive,
	readArchiveJson,
	extractArchiveEntry,
	type ArchiveLimits
} from '../archive';
import type { MediaItem, ServiceBundle, ServiceItem, SlideGroup } from '../../../src/lib/types';

const MANIFEST_PATH = 'service.json';
const ASSET_ROOT = 'assets';

type RewriteOptions = {
	requireRelink?: boolean;
};

function parseCustomData(value: string | null): Record<string, unknown> | null {
	if (!value) return null;
	try {
		const parsed = JSON.parse(value);
		return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
			? (parsed as Record<string, unknown>)
			: null;
	} catch {
		return null;
	}
}

function safeAssetName(filePath: string, index: number): string {
	const parsed = path.parse(filePath);
	const base = (parsed.name || 'asset')
		.replace(/[^a-z0-9._-]+/gi, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 80);
	const ext = parsed.ext.replace(/[^a-z0-9.]/gi, '').slice(0, 16);
	return `${String(index).padStart(4, '0')}-${base || 'asset'}${ext}`;
}

function addPath(paths: Set<string>, filePath: unknown) {
	if (typeof filePath !== 'string') return;
	if (!filePath.trim()) return;
	if (!path.isAbsolute(filePath)) return;
	paths.add(filePath);
}

function collectCustomDataAssets(item: ServiceItem, paths: Set<string>) {
	const data = parseCustomData(item.custom_data);
	if (!data) return;
	addPath(paths, data.filePath);
	addPath(paths, data.subtitlePath);
	addPath(paths, data.subtitleSourcePath);
	if (!Array.isArray(data.slides)) return;
	for (const slide of data.slides) {
		if (!slide || typeof slide !== 'object') continue;
		const theme = (slide as { theme?: unknown }).theme;
		if (!theme || typeof theme !== 'object') continue;
		addPath(paths, (theme as { background_image_path?: unknown }).background_image_path);
	}
}

function collectBundleAssetPaths(bundle: ServiceBundle): string[] {
	const paths = new Set<string>();
	for (const media of bundle.media) {
		addPath(paths, media.file_path);
		addPath(paths, media.subtitle_path);
		addPath(paths, media.subtitle_source_path);
	}
	for (const group of bundle.slideGroups) {
		for (const slide of group.slides ?? []) {
			addPath(paths, slide.background_image_path);
		}
	}
	for (const item of bundle.service.items) {
		collectCustomDataAssets(item, paths);
	}
	return [...paths];
}

function mappedPath(
	filePath: string | null,
	pathMap: Map<string, string>,
	fallback: string | null
) {
	if (!filePath) return fallback;
	return pathMap.get(filePath) ?? fallback;
}

function rewriteMediaItem(
	media: MediaItem,
	pathMap: Map<string, string>,
	options: RewriteOptions
): MediaItem {
	const relink = options.requireRelink;
	return {
		...media,
		file_path: relink ? '' : (mappedPath(media.file_path, pathMap, media.file_path) ?? ''),
		subtitle_path: relink ? null : mappedPath(media.subtitle_path, pathMap, media.subtitle_path),
		subtitle_source_path: relink
			? null
			: mappedPath(media.subtitle_source_path, pathMap, media.subtitle_source_path),
		subtitle_offset_ms: relink ? 0 : media.subtitle_offset_ms,
		subtitle_position: relink ? 'bottom' : media.subtitle_position,
		last_verified_at: relink ? null : media.last_verified_at
	};
}

function rewriteServiceItem(
	item: ServiceItem,
	pathMap: Map<string, string>,
	options: RewriteOptions
): ServiceItem {
	const data = parseCustomData(item.custom_data);
	if (!data) return item;
	const relink = options.requireRelink;
	if ('filePath' in data)
		data.filePath = relink ? '' : mappedPath(String(data.filePath), pathMap, '');
	if ('subtitlePath' in data) {
		data.subtitlePath = relink ? null : mappedPath(String(data.subtitlePath), pathMap, null);
	}
	if ('subtitleSourcePath' in data) {
		data.subtitleSourcePath = relink
			? null
			: mappedPath(String(data.subtitleSourcePath), pathMap, null);
	}
	if (relink) {
		if ('subtitleOffsetMs' in data) data.subtitleOffsetMs = 0;
		if ('subtitlePosition' in data) data.subtitlePosition = 'bottom';
	}
	if (Array.isArray(data.slides)) {
		data.slides = data.slides.map((slide) => {
			if (!slide || typeof slide !== 'object') return slide;
			const theme = (slide as { theme?: unknown }).theme;
			if (!theme || typeof theme !== 'object') return slide;
			const backgroundPath = (theme as { background_image_path?: unknown }).background_image_path;
			if (typeof backgroundPath !== 'string') return slide;
			return {
				...(slide as Record<string, unknown>),
				theme: {
					...(theme as Record<string, unknown>),
					background_image_path: relink ? null : mappedPath(backgroundPath, pathMap, backgroundPath)
				}
			};
		});
	}
	return { ...item, custom_data: JSON.stringify(data) };
}

function rewriteSlideGroups(
	groups: SlideGroup[],
	pathMap: Map<string, string>,
	options: RewriteOptions
): SlideGroup[] {
	return groups.map((group) => ({
		...group,
		slides: (group.slides ?? []).map((slide) => ({
			...slide,
			background_image_path: options.requireRelink
				? null
				: mappedPath(slide.background_image_path, pathMap, slide.background_image_path)
		}))
	}));
}

export function rewriteServiceBundleAssetPaths(
	bundle: ServiceBundle,
	pathMap: Map<string, string>,
	options: RewriteOptions = {}
): ServiceBundle {
	return {
		...bundle,
		service: {
			...bundle.service,
			items: bundle.service.items.map((item) => rewriteServiceItem(item, pathMap, options))
		},
		media: bundle.media.map((media) => rewriteMediaItem(media, pathMap, options)),
		slideGroups: rewriteSlideGroups(bundle.slideGroups, pathMap, options)
	};
}

export async function writeServiceBundleArchive(filePath: string, bundle: ServiceBundle) {
	const zip = new JSZip();
	const pathMap = new Map<string, string>();
	const assetPaths = collectBundleAssetPaths(bundle);
	const streams: Readable[] = [];
	const temporaryPath = path.join(
		path.dirname(filePath),
		`.${path.basename(filePath)}.${randomUUID()}.tmp`
	);
	try {
		for (const [index, assetPath] of assetPaths.entries()) {
			const stat = await fs.promises.stat(assetPath).catch(() => null);
			if (!stat?.isFile()) continue;
			const archivePath = `${ASSET_ROOT}/${safeAssetName(assetPath, index + 1)}`;
			pathMap.set(assetPath, archivePath);
			// Open one source at a time as JSZip consumes it, rather than opening every media file.
			const stream = Readable.from(
				(async function* () {
					yield* fs.createReadStream(assetPath);
				})()
			);
			streams.push(stream);
			const compressedMedia =
				/\.(mp4|webm|mov|avi|mkv|mp3|ogg|m4a|flac|png|jpe?g|webp|gif|zip)$/i.test(assetPath);
			zip.file(archivePath, stream, { compression: compressedMedia ? 'STORE' : 'DEFLATE' });
		}
		zip.file(
			MANIFEST_PATH,
			JSON.stringify(rewriteServiceBundleAssetPaths(bundle, pathMap), null, 2)
		);
		await pipeline(
			zip.generateNodeStream({ streamFiles: true, compression: 'DEFLATE' }),
			fs.createWriteStream(temporaryPath, { flags: 'wx' })
		);
		await fs.promises.rename(temporaryPath, filePath);
	} finally {
		for (const stream of streams) stream.destroy();
		await fs.promises.rm(temporaryPath, { force: true });
	}
}

export async function readServiceBundleArchive(
	filePath: string,
	extractRoot: string,
	overrides: Partial<ArchiveLimits> = {}
) {
	const limits = { ...ARCHIVE_LIMITS, ...overrides };
	const { zip, entries } = await openBoundedArchive(filePath, limits);
	const assetMap = new Map<string, string>();
	const bundleDirectory = path.join(extractRoot, randomUUID());
	try {
		const bundle = validatedServiceBundle(
			await readArchiveJson(zip, entries.get(MANIFEST_PATH), limits.maxManifestBytes)
		);
		for (const [entryPath, entry] of entries) {
			if (!entryPath.startsWith(`${ASSET_ROOT}/`) || entryPath.endsWith('/')) continue;
			// Numbered names also prevent distinct ZIP paths with the same basename overwriting each other.
			const targetPath = path.join(
				bundleDirectory,
				safeAssetName(path.basename(entryPath), assetMap.size + 1)
			);
			await fs.promises.mkdir(bundleDirectory, { recursive: true });
			await extractArchiveEntry(zip, entry, targetPath);
			assetMap.set(entryPath, targetPath);
		}
		return rewriteServiceBundleAssetPaths(bundle, assetMap);
	} catch (error) {
		await fs.promises.rm(bundleDirectory, { recursive: true, force: true });
		throw error;
	} finally {
		zip.close();
	}
}
