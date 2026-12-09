import { runDatabaseWorker } from '../database-jobs';

interface ImportResult {
	bibleId: string;
	bookCount: number;
	verseCount: number;
}

export function importBibleInBackground(
	databasePath: string,
	filePath: string
): Promise<ImportResult> {
	return runDatabaseWorker('bible-import-worker.cjs', { databasePath, filePath });
}
