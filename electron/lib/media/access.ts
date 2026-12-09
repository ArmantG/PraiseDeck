import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { getRawDb } from '../db';

const allowedPaths = new Set<string>();

function resolveFile(filePath: string): string | null {
	if (!path.isAbsolute(filePath) || filePath.includes('\0')) return null;
	try {
		const resolved = fs.realpathSync(filePath);
		return fs.statSync(resolved).isFile() ? resolved : null;
	} catch {
		return null;
	}
}

export function allowMediaPath(filePath: string | null | undefined) {
	const resolved = filePath && resolveFile(filePath);
	if (resolved) allowedPaths.add(resolved);
}

function isReferencedMedia(filePath: string, resolved: string): boolean {
	try {
		const db = getRawDb();
		return Boolean(
			db
				.prepare(
					`WITH requested(file_path) AS (VALUES (?), (?)),
				 snapshots(data) AS (
					SELECT CASE WHEN json_valid(custom_data) THEN custom_data ELSE '{}' END
					FROM service_items
				 )
				 SELECT 1 FROM requested
				 WHERE EXISTS (
					SELECT 1 FROM media_items
					WHERE requested.file_path IN (file_path, subtitle_path, subtitle_source_path)
				 ) OR EXISTS (
					SELECT 1 FROM slides WHERE background_image_path = requested.file_path
				 ) OR EXISTS (
					SELECT 1 FROM themes WHERE background_image_path = requested.file_path
				 ) OR EXISTS (
					SELECT 1 FROM snapshots
					WHERE requested.file_path IN (
						json_extract(data, '$.filePath'), json_extract(data, '$.subtitlePath'),
						json_extract(data, '$.subtitleSourcePath')
					) OR EXISTS (
						SELECT 1 FROM json_each(data, '$.slides') AS slide
						WHERE CASE WHEN slide.type = 'object' THEN requested.file_path IN (
							json_extract(slide.value, '$.filePath'),
							json_extract(slide.value, '$.subtitlePath'),
							json_extract(slide.value, '$.subtitleSourcePath'),
							json_extract(slide.value, '$.theme.background_image_path')
						) END
					)
				 ) LIMIT 1`
				)
				.get(filePath, resolved)
		);
	} catch {
		// Database access can be paused during restore.
		return false;
	}
}

export function allowedMediaFilePath(filePath: string): string | null {
	const resolved = resolveFile(filePath);
	if (!resolved) return null;
	if (allowedPaths.has(resolved)) return resolved;
	const userDataPath = path.resolve(app.getPath('userData'));
	let userDataRoot = userDataPath;
	try {
		userDataRoot = fs.realpathSync(userDataPath);
	} catch {
		// The directory may not have been created yet.
	}
	const relative = path.relative(userDataRoot, resolved);
	const insideUserData =
		relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
	if (insideUserData || isReferencedMedia(filePath, resolved)) {
		return resolved;
	}
	return null;
}

export function isMediaPathAllowed(filePath: string): boolean {
	return allowedMediaFilePath(filePath) !== null;
}
