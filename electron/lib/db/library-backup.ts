import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import Database from 'better-sqlite3';
import JSZip from 'jszip';
import {
	ARCHIVE_LIMITS,
	openBoundedArchive,
	readArchiveJson,
	extractArchiveEntry
} from '../archive';

const pathKeys = new Set([
	'filePath',
	'subtitlePath',
	'subtitleSourcePath',
	'background_image_path',
	'file_path',
	'subtitle_path',
	'subtitle_source_path'
]);
const assetColumns = {
	media_items: ['file_path', 'subtitle_path', 'subtitle_source_path'],
	themes: ['background_image_path'],
	slides: ['background_image_path']
};

function rewriteJson(value: unknown, remap: (value: string) => string): unknown {
	if (Array.isArray(value)) return value.map((item) => rewriteJson(item, remap));
	if (!value || typeof value !== 'object') return value;
	return Object.fromEntries(
		Object.entries(value).map(([key, child]) => [
			key,
			pathKeys.has(key) && typeof child === 'string' && child
				? remap(child)
				: rewriteJson(child, remap)
		])
	);
}

// All SQL identifiers come from the fixed schema below, never from the archive.
function* readRows(db: Database.Database, table: string, columns: string[]) {
	let after: string | undefined;
	while (true) {
		const rows = db
			.prepare(
				`SELECT id, ${columns.join(', ')} FROM ${table} ${after === undefined ? '' : 'WHERE id > ?'} ORDER BY id LIMIT 250`
			)
			.all(...(after === undefined ? [] : [after])) as Record<string, string | null>[];
		if (!rows.length) return;
		for (const row of rows) yield row;
		after = rows[rows.length - 1].id!;
	}
}

function rewriteDatabasePaths(db: Database.Database, remap: (value: string) => string) {
	for (const [table, columns] of Object.entries(assetColumns)) {
		for (const row of readRows(db, table, columns)) {
			for (const column of columns) {
				const original = row[column];
				if (original)
					db.prepare(`UPDATE ${table} SET ${column} = ? WHERE id = ?`).run(remap(original), row.id);
			}
		}
	}
	for (const row of readRows(db, 'service_items', ['custom_data', 'snapshot_data'])) {
		for (const column of ['custom_data', 'snapshot_data']) {
			if (!row[column]) continue;
			let data: unknown;
			try {
				data = JSON.parse(row[column]);
			} catch {
				continue;
			}
			db.prepare(`UPDATE service_items SET ${column} = ? WHERE id = ?`).run(
				JSON.stringify(rewriteJson(data, remap)),
				row.id
			);
		}
	}
	for (const row of readRows(db, 'service_item_overrides', ['override_type', 'override_value'])) {
		let value = row.override_value!;
		if (pathKeys.has(row.override_type!) && value) value = remap(value);
		else {
			let data: unknown;
			try {
				data = JSON.parse(value);
			} catch {
				continue;
			}
			value = JSON.stringify(rewriteJson(data, remap));
		}
		db.prepare('UPDATE service_item_overrides SET override_value = ? WHERE id = ?').run(
			value,
			row.id
		);
	}
}

type BackupFile = { path: string; bytes: number; sha256: string };

export async function writeLibraryBackup(
	db: Database.Database,
	destination: string,
	nativeBinding?: string
) {
	if (path.resolve(db.name) === path.resolve(destination))
		throw new Error('Choose a backup outside the active database.');
	const workspace = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'praisedeck-backup-'));
	const snapshotPath = path.join(workspace, 'library.db');
	const temporary = `${destination}.${randomUUID()}.tmp`;
	const streams: Readable[] = [];
	let snapshot: Database.Database | undefined;
	try {
		await db.backup(snapshotPath);
		snapshot = new Database(snapshotPath, { fileMustExist: true, nativeBinding });
		const paths = new Map<string, string>();
		snapshot.transaction(() =>
			rewriteDatabasePaths(snapshot!, (source) => {
				if (!paths.has(source)) {
					if (paths.size >= ARCHIVE_LIMITS.maxEntries - 2)
						throw new Error('The backup exceeds the asset count limit.');
					const ext = path
						.extname(source)
						.replace(/[^a-z0-9.]/gi, '')
						.slice(0, 16);
					paths.set(source, `assets/${String(paths.size + 1).padStart(5, '0')}${ext}`);
				}
				return paths.get(source)!;
			})
		)();
		snapshot.close();
		snapshot = undefined;
		const zip = new JSZip();
		const files: BackupFile[] = [];
		let total = 0;
		for (const [source, entryPath] of [[snapshotPath, 'library.db'], ...paths] as [
			string,
			string
		][]) {
			if (path.resolve(source) === path.resolve(destination))
				throw new Error('Choose a backup outside the media files.');
			const stat = await fs.promises.stat(source).catch(() => null);
			if (!stat?.isFile())
				throw new Error(
					`Backup stopped: missing or unavailable media: ${path.basename(source)}. Relink it before backing up.`
				);
			total += stat.size;
			if (total > ARCHIVE_LIMITS.maxExpandedBytes - ARCHIVE_LIMITS.maxManifestBytes)
				throw new Error('The backup exceeds the expanded size limit.');
			const stream = Readable.from(
				(async function* () {
					const hash = createHash('sha256');
					let bytes = 0;
					for await (const chunk of fs.createReadStream(source)) {
						bytes += chunk.length;
						if (bytes > stat.size)
							throw new Error('A media file changed while it was being backed up. Try again.');
						hash.update(chunk);
						yield chunk;
					}
					const after = await fs.promises.stat(source);
					if (bytes !== stat.size || after.size !== stat.size || after.mtimeMs !== stat.mtimeMs)
						throw new Error('A media file changed while it was being backed up. Try again.');
					files.push({ path: entryPath, bytes, sha256: hash.digest('hex') });
				})()
			);
			streams.push(stream);
			zip.file(entryPath, stream, {
				compression: /\.(db|vtt|srt|svg|txt)$/i.test(source) ? 'DEFLATE' : 'STORE'
			});
		}
		// JSZip consumes entries in insertion order; hashes are ready when it reaches the manifest.
		zip.file(
			'backup.json',
			Readable.from(
				(async function* () {
					const manifest = Buffer.from(
						JSON.stringify({ format: 'praisedeck-library', version: 1, files })
					);
					if (manifest.length > ARCHIVE_LIMITS.maxManifestBytes)
						throw new Error('The backup manifest exceeds its size limit.');
					yield manifest;
				})()
			)
		);
		await pipeline(
			zip.generateNodeStream({ streamFiles: true }),
			fs.createWriteStream(temporary, { flags: 'wx' })
		);
		await fs.promises.rename(temporary, destination);
		return paths.size;
	} finally {
		snapshot?.close();
		for (const stream of streams) stream.destroy();
		await fs.promises.rm(temporary, { force: true });
		await fs.promises.rm(workspace, { recursive: true, force: true });
	}
}

export async function prepareLibraryRestore(
	archivePath: string,
	assetRoot: string,
	nativeBinding?: string
) {
	const { zip, entries } = await openBoundedArchive(archivePath);
	const directory = path.join(assetRoot, randomUUID());
	let snapshot: Database.Database | undefined;
	try {
		const manifest = (await readArchiveJson(
			zip,
			entries.get('backup.json'),
			ARCHIVE_LIMITS.maxManifestBytes
		)) as { format?: unknown; version?: unknown; files?: unknown } | null;
		if (
			manifest?.format !== 'praisedeck-library' ||
			manifest.version !== 1 ||
			!Array.isArray(manifest.files) ||
			manifest.files.length > ARCHIVE_LIMITS.maxEntries - 1
		)
			throw new Error('Choose a valid PraiseDeck church backup.');
		const paths = new Map<string, string>();
		for (const file of manifest.files as BackupFile[]) {
			if (
				!file ||
				typeof file.path !== 'string' ||
				!/^(library\.db|assets\/\d{5}[a-zA-Z0-9.]*)$/.test(file.path) ||
				paths.has(file.path) ||
				!Number.isSafeInteger(file.bytes) ||
				file.bytes < 0 ||
				typeof file.sha256 !== 'string' ||
				!/^[a-f0-9]{64}$/.test(file.sha256)
			)
				throw new Error('The backup contains an invalid file manifest.');
			const entry = entries.get(file.path);
			if (!entry || entry.uncompressedSize !== file.bytes)
				throw new Error('The backup is missing a file or has an invalid size.');
			paths.set(file.path, path.join(directory, path.basename(file.path)));
		}
		if (!paths.has('library.db')) throw new Error('The backup is missing its database.');
		await fs.promises.mkdir(directory, { recursive: true });
		for (const file of manifest.files as BackupFile[]) {
			const destination = paths.get(file.path)!;
			await extractArchiveEntry(zip, entries.get(file.path)!, destination);
			const hash = createHash('sha256');
			for await (const chunk of fs.createReadStream(destination)) hash.update(chunk);
			if (hash.digest('hex') !== file.sha256)
				throw new Error('The backup contains a corrupt file. Current data has not been replaced.');
		}
		const databasePath = paths.get('library.db')!;
		snapshot = new Database(databasePath, { fileMustExist: true, nativeBinding });
		if (snapshot.pragma('quick_check', { simple: true }) !== 'ok')
			throw new Error('The backup database failed its integrity check.');
		snapshot.transaction(() =>
			rewriteDatabasePaths(snapshot!, (source) => {
				if (!source.startsWith('assets/') || !paths.has(source))
					throw new Error('The backup is missing referenced media.');
				return paths.get(source)!;
			})
		)();
		snapshot.close();
		snapshot = undefined;
		return { databasePath, directory };
	} catch (error) {
		snapshot?.close();
		await fs.promises.rm(directory, { recursive: true, force: true });
		throw error;
	} finally {
		zip.close();
	}
}
