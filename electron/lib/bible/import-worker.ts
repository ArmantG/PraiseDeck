import { parentPort, workerData } from 'node:worker_threads';
import { randomUUID } from 'node:crypto';
import { statSync } from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { sqliteNativeBinding } from '../db/native-binding';
import { parseBibleXmlFile } from './xml-import';

const { databasePath, filePath } = workerData as { databasePath: string; filePath: string };
let raw: Database.Database | undefined;

try {
	if (statSync(filePath).size > 128 * 1024 * 1024) {
		throw new Error('Bible XML files must be 128 MB or smaller.');
	}
	const parsed = parseBibleXmlFile(filePath);
	if (!parsed.books.some((book) => book.chapters.some((chapter) => chapter.verses.length > 0))) {
		throw new Error('No Bible verses were found in that XML file.');
	}
	// The main process initializes/migrates the database before starting this job.
	// This worker is unpacked beside the native module in packaged apps. Resolve the
	// binding explicitly: the default bindings helper lives inside app.asar.
	const nativeBinding = sqliteNativeBinding(
		path.resolve(__dirname, '../../node_modules/better-sqlite3')
	);
	raw = new Database(databasePath, { fileMustExist: true, nativeBinding });
	raw.pragma('busy_timeout = 5000');
	raw.pragma('foreign_keys = ON');
	const db = raw;
	const bibleId = randomUUID();
	let verseCount = 0;
	db.transaction(() => {
		const existing = db
			.prepare(
				'SELECT id FROM bibles WHERE lower(name) = lower(?) OR lower(abbreviation) = lower(?)'
			)
			.get(parsed.name, parsed.abbreviation);
		if (existing) throw new Error(`${parsed.name} appears to be imported already.`);
		db.prepare(
			`INSERT INTO bibles (id, name, abbreviation, language, source_format, license_note, imported_at)
			VALUES (?, ?, ?, ?, ?, ?, ?)`
		).run(
			bibleId,
			parsed.name,
			parsed.abbreviation,
			parsed.language,
			parsed.sourceFormat,
			parsed.licenseNote,
			Date.now()
		);
		const insertBook = db.prepare(
			`INSERT INTO bible_books (id, bible_id, canonical_order, code, name, short_name) VALUES (?, ?, ?, ?, ?, ?)`
		);
		const insertVerse = db.prepare(
			`INSERT INTO bible_verses (id, bible_id, book_id, chapter, verse, text, heading, paragraph_marker) VALUES (?, ?, ?, ?, ?, ?, NULL, 0)`
		);
		parsed.books.forEach((book, index) => {
			const bookId = randomUUID();
			insertBook.run(bookId, bibleId, index + 1, book.code, book.name, book.shortName);
			for (const chapter of book.chapters) {
				for (const verse of chapter.verses) {
					insertVerse.run(randomUUID(), bibleId, bookId, chapter.number, verse.number, verse.text);
					verseCount++;
				}
			}
		});
	}).immediate();
	parentPort?.postMessage({ result: { bibleId, bookCount: parsed.books.length, verseCount } });
} catch (error) {
	const message = error instanceof Error ? error.message : '';
	const expected =
		/^(Unsupported Bible XML|No Bible verses|Bible XML files)|appears to be imported already\.$/.test(
			message
		);
	parentPort?.postMessage({
		error: expected
			? message
			: 'Could not import that Bible. No changes were saved. Check that the file is readable and valid.'
	});
} finally {
	raw?.close();
}
