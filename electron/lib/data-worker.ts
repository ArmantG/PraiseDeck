import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { parentPort, workerData } from 'node:worker_threads';
import Database from 'better-sqlite3';
import { sqliteNativeBinding } from './db/native-binding';
import { ARCHIVE_LIMITS } from './archive';
import { prepareLibraryRestore, writeLibraryBackup } from './db/library-backup';
import {
	readServiceBundleArchive,
	rewriteServiceBundleAssetPaths
} from './ipc/service-bundle-archive';
import { validatedServiceBundle } from './ipc/validation';
import { insertServiceBundle } from './ipc/service-import';

type Job =
	| { action: 'backup'; databasePath: string; destination: string }
	| { action: 'import'; databasePath: string; filePath: string; assetRoot: string }
	| { action: 'prepare-restore'; filePath: string; assetRoot: string };

async function run(job: Job) {
	const nativeBinding = sqliteNativeBinding(
		path.resolve(__dirname, '../../node_modules/better-sqlite3')
	);
	if (job.action === 'prepare-restore')
		return prepareLibraryRestore(job.filePath, job.assetRoot, nativeBinding);
	const db = new Database(job.databasePath, { fileMustExist: true, nativeBinding });
	db.pragma('busy_timeout = 5000');
	db.pragma('foreign_keys = ON');
	let directory: string | undefined;
	let committed = false;
	try {
		if (job.action === 'backup')
			return await writeLibraryBackup(db, job.destination, nativeBinding);
		let bundle;
		if (path.extname(job.filePath).toLowerCase() === '.praisedeck-service') {
			directory = path.join(job.assetRoot, randomUUID());
			bundle = await readServiceBundleArchive(job.filePath, directory);
		} else {
			const chunks: Buffer[] = [];
			let bytes = 0;
			for await (const chunk of fs.createReadStream(job.filePath)) {
				bytes += chunk.length;
				if (bytes > ARCHIVE_LIMITS.maxManifestBytes)
					throw new Error('The service JSON exceeds the supported size limit.');
				chunks.push(chunk);
			}
			bundle = rewriteServiceBundleAssetPaths(
				validatedServiceBundle(JSON.parse(Buffer.concat(chunks).toString('utf8'))),
				new Map(),
				{ requireRelink: true }
			);
		}
		const result = insertServiceBundle(db, validatedServiceBundle(bundle));
		committed = true;
		return result;
	} finally {
		db.close();
		if (directory && !committed) await fs.promises.rm(directory, { recursive: true, force: true });
	}
}

run(workerData as Job).then(
	(result) => parentPort?.postMessage({ result }),
	(error: unknown) =>
		parentPort?.postMessage({
			error: error instanceof Error ? error.message : 'The operation failed. Please try again.'
		})
);
