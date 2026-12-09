import { app, BrowserWindow, screen } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { StagePayload } from '../../../src/lib/types';
import { logError } from '../logging';
import { outputState } from '../output-state';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEV_URL = process.env['ELECTRON_RENDERER_URL'] ?? 'http://localhost:5173';
const isDev = !app.isPackaged && process.env['CHURCH_PRESENTATION_FORCE_PACKAGED_RUNTIME'] !== '1';

let stageWindow: BrowserWindow | null = null;
let lastPayload: StagePayload | null = null;
const stateListeners = new Set<(open: boolean) => void>();

function notifyState(open: boolean) {
	for (const listener of stateListeners) {
		listener(open);
	}
}

export function getStageWindow(): BrowserWindow | null {
	return stageWindow && !stageWindow.isDestroyed() ? stageWindow : null;
}

export function isStageWindowOpen(): boolean {
	return getStageWindow() !== null;
}

export function subscribeStageState(listener: (open: boolean) => void): () => void {
	stateListeners.add(listener);
	return () => {
		stateListeners.delete(listener);
	};
}

export function getLastStagePayload(): StagePayload | null {
	return lastPayload;
}

export function publishStage(payload: StagePayload | null) {
	lastPayload = payload;
	getStageWindow()?.webContents.send('stage:update', payload);
}

/**
 * Open the singer/musician confidence monitor.
 * Uses a dedicated third display if one exists, otherwise opens on the primary display
 * so it never covers the congregation's live projector output.
 */
export function openStageWindow(): BrowserWindow {
	const existing = getStageWindow();
	if (existing) {
		existing.show();
		existing.focus();
		return existing;
	}
	const primary = screen.getPrimaryDisplay();
	const liveDisplayId =
		outputState.getState().actualDisplayId ?? outputState.getState().targetDisplayId;
	const thirdDisplay = screen
		.getAllDisplays()
		.find((d) => d.id !== primary.id && d.id !== liveDisplayId);
	const display = thirdDisplay ?? primary;
	const { x, y, width, height } = display.bounds;
	const w = Math.min(1100, Math.floor(width * 0.8));
	const h = Math.min(620, Math.floor(height * 0.8));
	const win = new BrowserWindow({
		x: x + Math.round((width - w) / 2),
		y: y + Math.round((height - h) / 2),
		width: w,
		height: h,
		minWidth: 480,
		minHeight: 270,
		title: 'Stage Display',
		autoHideMenuBar: true,
		backgroundColor: '#000000',
		webPreferences: {
			preload: path.join(__dirname, 'live-preload.cjs'),
			contextIsolation: true,
			nodeIntegration: false,
			sandbox: true
		}
	});
	stageWindow = win;
	notifyState(true);
	win.webContents.on('did-finish-load', () => {
		if (stageWindow === win && !win.isDestroyed() && lastPayload) {
			win.webContents.send('stage:update', lastPayload);
		}
	});
	win.once('closed', () => {
		if (stageWindow === win) {
			stageWindow = null;
			notifyState(false);
		}
	});
	void win.loadURL(isDev ? `${DEV_URL}/stage` : 'app://localhost/stage').catch((error) => {
		if (!win.isDestroyed()) logError('stage:load', error);
	});
	return win;
}

export function closeStageWindow() {
	const win = getStageWindow();
	if (!win) return;
	if (stageWindow === win) {
		stageWindow = null;
		notifyState(false);
	}
	win.destroy();
}
