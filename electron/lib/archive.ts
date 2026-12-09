import fs from 'node:fs';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { openPromise, type Entry, type ZipFile } from 'yauzl';

export const ARCHIVE_LIMITS = {
	maxArchiveBytes: 16 * 1024 ** 3,
	maxExpandedBytes: 16 * 1024 ** 3,
	maxManifestBytes: 16 * 1024 ** 2,
	maxEntries: 10_000
};
export type ArchiveLimits = typeof ARCHIVE_LIMITS;

// Only entry metadata is retained. File contents are read one stream at a time.
export async function openBoundedArchive(filePath: string, limits: ArchiveLimits = ARCHIVE_LIMITS) {
	const stat = await fs.promises.stat(filePath);
	if (!stat.isFile() || stat.size > limits.maxArchiveBytes)
		throw new Error('The archive exceeds the supported file size limit.');
	const zip = await openPromise(filePath, {
		autoClose: false,
		lazyEntries: true,
		validateEntrySizes: true,
		strictFileNames: true
	});
	try {
		if (zip.entryCount > limits.maxEntries) throw new Error('The archive exceeds the entry limit.');
		const entries = new Map<string, Entry>();
		let expanded = 0;
		for await (const entry of zip.eachEntry()) {
			if (entries.size >= limits.maxEntries)
				throw new Error('The archive exceeds the entry limit.');
			if (entry.fileName.length > 4096 || entries.has(entry.fileName))
				throw new Error('The archive contains an invalid or duplicate entry name.');
			if (entry.isEncrypted()) throw new Error('Encrypted archives are not supported.');
			expanded += entry.uncompressedSize;
			if (!Number.isSafeInteger(expanded) || expanded > limits.maxExpandedBytes)
				throw new Error('The archive exceeds the expanded size limit.');
			entries.set(entry.fileName, entry);
		}
		return { zip, entries };
	} catch (error) {
		zip.close();
		throw error;
	}
}

export async function readArchiveJson(zip: ZipFile, entry: Entry | undefined, maxBytes: number) {
	if (!entry) throw new Error('The archive is missing its manifest.');
	if (entry.uncompressedSize > maxBytes)
		throw new Error('The archive manifest exceeds its size limit.');
	const chunks: Buffer[] = [];
	let bytes = 0;
	for await (const chunk of await zip.openReadStreamPromise(entry)) {
		bytes += chunk.length;
		if (bytes > maxBytes) throw new Error('The archive manifest exceeds its size limit.');
		chunks.push(chunk);
	}
	return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
}

export async function extractArchiveEntry(zip: ZipFile, entry: Entry, destination: string) {
	let bytes = 0;
	await pipeline(
		await zip.openReadStreamPromise(entry),
		new Transform({
			transform(chunk: Buffer, _encoding, callback) {
				bytes += chunk.length;
				callback(
					bytes > entry.uncompressedSize ? new Error('Invalid archive entry size.') : null,
					chunk
				);
			}
		}),
		fs.createWriteStream(destination, { flags: 'wx' })
	);
}
