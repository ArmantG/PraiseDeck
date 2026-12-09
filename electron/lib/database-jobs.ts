import { app } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { logError } from './logging';

let running = false;
export function isDatabaseJobRunning() {
	return running;
}

export async function withDatabaseJob<T>(operation: () => Promise<T>): Promise<T> {
	if (running) throw new Error('An import or backup is already running. Wait for it to finish.');
	running = true;
	try {
		return await operation();
	} finally {
		running = false;
	}
}

export function runDatabaseWorker<T>(entry: string, workerData: unknown): Promise<T> {
	return withDatabaseJob(() => startDatabaseWorker<T>(entry, workerData));
}

// The caller must hold the database job lock across this worker and any follow-up writes.
export function startDatabaseWorker<T>(entry: string, workerData: unknown): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		const workerPath = app.isPackaged
			? path.join(process.resourcesPath, 'app.asar.unpacked', 'electron', 'dist', entry)
			: fileURLToPath(new URL(`./${entry}`, import.meta.url));
		const worker = new Worker(workerPath, { workerData });
		let response: { result?: T; error?: string } | undefined;
		let failed = false;
		worker.once('message', (message) => {
			response = message;
		});
		worker.once('error', (error) => {
			failed = true;
			logError(entry, error);
		});
		// The handle must be closed before another import or restore can start.
		worker.once('exit', (code) => {
			if (failed || code !== 0 || !response)
				reject(
					new Error(
						'The background operation stopped unexpectedly. Check your library before trying again.'
					)
				);
			else if (response.error) reject(new Error(response.error));
			else if (response.result !== undefined) resolve(response.result);
			else reject(new Error('The background operation returned no result.'));
		});
	});
}
