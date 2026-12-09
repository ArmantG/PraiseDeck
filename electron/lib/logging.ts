import { app, type BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

export function getLogPath(): string {
	return path.join(app.getPath('userData'), 'praisedeck.log');
}

export function logError(scope: string, error: unknown) {
	try {
		const message =
			error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error);
		logMessage(scope, message);
	} catch {
		// Logging must never crash the app.
	}
}

export function logMessage(scope: string, message: string) {
	try {
		fs.appendFileSync(getLogPath(), `[${new Date().toISOString()}] ${scope}\n${message}\n\n`);
	} catch {
		// Logging must never crash the app.
	}
}

function consoleMessageFromArgs(args: unknown[]): string | null {
	const details = args[1];
	if (details && typeof details === 'object' && 'message' in details) {
		const message = String((details as { message?: unknown }).message ?? '');
		const level = String((details as { level?: unknown }).level ?? '');
		const sourceId = String((details as { sourceId?: unknown }).sourceId ?? '');
		const lineNumber = String((details as { lineNumber?: unknown }).lineNumber ?? '');
		return [level, message, sourceId, lineNumber].filter(Boolean).join(' | ');
	}
	const [, level, message, line, sourceId] = args;
	if (message === undefined) return null;
	return [level, message, sourceId, line].filter((value) => value !== undefined).join(' | ');
}

function shouldLogRendererMessage(message: string): boolean {
	return /content security policy|refused to|violat|blocked|not allowed|local-media/i.test(message);
}

export function registerRendererLogging(win: BrowserWindow, label: string) {
	win.webContents.on('console-message', (...args: unknown[]) => {
		const message = consoleMessageFromArgs(args);
		if (message && shouldLogRendererMessage(message)) {
			logMessage(`${label}:console`, message);
		}
	});

	win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
		logMessage(`${label}:did-fail-load`, `${errorCode} ${errorDescription} ${validatedURL}`);
	});
}

function crashMarkerPath() {
	return path.join(app.getPath('userData'), 'crash-pending');
}

/** Remember a crash so the next launch can point the operator at the diagnostics report. */
export function markCrash(reason: string) {
	try {
		fs.writeFileSync(crashMarkerPath(), `${new Date().toISOString()} ${reason}\n`);
	} catch {
		// Never crash while recording a crash.
	}
}

/** True once after a crash was recorded; clears the marker. */
export function consumeCrashMarker(): boolean {
	try {
		fs.unlinkSync(crashMarkerPath());
		return true;
	} catch {
		return false;
	}
}

export function registerProcessLogging() {
	app.on('render-process-gone', (_event, _contents, details) => {
		logMessage('render-process-gone', `${details.reason} (exit ${details.exitCode})`);
		if (details.reason !== 'clean-exit') markCrash(`render-process-gone:${details.reason}`);
	});
	process.on('uncaughtException', (error) => {
		logError('uncaughtException', error);
		markCrash('uncaughtException');
	});
	process.on('unhandledRejection', (error) => {
		logError('unhandledRejection', error);
	});
}
