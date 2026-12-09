import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import {
	closeDatabase,
	getDatabasePath,
	getRawDb,
	initDatabase,
	pauseDatabaseAccess
} from './index';

function sameFile(a: string, b: string): boolean {
	return (
		path.resolve(a) === path.resolve(b) ||
		(fs.existsSync(a) && fs.existsSync(b) && fs.realpathSync(a) === fs.realpathSync(b))
	);
}

export async function backupDatabaseFile(db: Database.Database, destination: string) {
	if (sameFile(db.name, destination))
		throw new Error('Choose a backup file outside the active database.');
	const temporary = `${destination}.${randomUUID()}.tmp`;
	try {
		await db.backup(temporary);
		await fs.promises.rename(temporary, destination);
	} finally {
		await fs.promises.rm(temporary, { force: true });
	}
}

export async function restoreDatabaseFile(sourcePath: string, safetyBackupPath: string) {
	initDatabase();
	const target = getDatabasePath();
	if (sameFile(sourcePath, target))
		throw new Error('Choose a backup file, not the active database.');
	const current = getRawDb();
	const resume = pauseDatabaseAccess(
		'Database restore is in progress. Restart PraiseDeck after it finishes.'
	);
	const candidatePath = `${target}.${randomUUID()}.restore`;
	let source: Database.Database | undefined;
	let succeeded = false;
	try {
		source = new Database(sourcePath, { readonly: true, fileMustExist: true });
		if (source.pragma('quick_check', { simple: true }) !== 'ok')
			throw new Error('The backup database failed its integrity check.');
		// Validate the core app schema while allowing older backups to migrate on restart.
		try {
			source.prepare('SELECT id, name FROM services LIMIT 0').all();
			source.prepare('SELECT id, title FROM songs LIMIT 0').all();
			source.prepare('SELECT id, name FROM themes LIMIT 0').all();
		} catch {
			throw new Error('Choose a valid PraiseDeck database backup.');
		}
		// Both snapshots include committed WAL data. A raw .db file copy does not.
		await source.backup(candidatePath);
		source.close();
		source = undefined;
		await backupDatabaseFile(current, safetyBackupPath);
		const [checkpoint] = current.pragma('wal_checkpoint(TRUNCATE)') as { busy: number }[];
		if (checkpoint.busy)
			throw new Error('The active database is still in use. Try restoring again.');
		closeDatabase();
		await fs.promises.rm(`${target}-wal`, { force: true });
		await fs.promises.rm(`${target}-shm`, { force: true });
		await fs.promises.rename(candidatePath, target);
		succeeded = true;
		// Keep database access paused until restart: no prepared statement may use the old data.
		return target;
	} finally {
		try {
			source?.close();
			await fs.promises.rm(candidatePath, { force: true });
		} finally {
			if (!succeeded) resume();
		}
	}
}
