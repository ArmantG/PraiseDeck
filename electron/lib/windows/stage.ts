import { app, BrowserWindow, screen } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { StagePayload } from '../../../src/lib/types';
import { logError } from '../logging';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEV_URL = process.env['ELECTRON_RENDERER_URL'] ?? 'http://localhost:5173';
const isDev = !app.isPackaged && process.env['CHURCH_PRESENTATION_FORCE_PACKAGED_RUNTIME'] !== '1';

let stageWindow: BrowserWindow | null = null;
let lastPayload: StagePayload | null = null;

export function getStageWindow(): BrowserWindow | null {
	return stageWindow && !stageWindow.isDestroyed() ? stageWindow : null;
}

export function getLastStagePayload(): StagePayload | null {
	return lastPayload;
}

export function publishStage(payload: StagePayload | null) {
	lastPayload = payload;
	getStageWindow()?.webContents.send('stage:update', payload);
}

/** Open the singer/musician confidence monitor, preferring a non-primary display. */
export function openStageWindow(): BrowserWindow {
	const existing = getStageWindow();
	if (existing) {
		existing.show();
		existing.focus();
		return existing;
	}
	const primaryId = screen.getPrimaryDisplay().id;
	const display =
		screen.getAllDisplays().find((d) => d.id !== primaryId) ?? screen.getPrimaryDisplay();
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
	win.once('closed', () => {
		if (stageWindow === win) stageWindow = null;
	});
	void win.loadURL(isDev ? `${DEV_URL}/stage` : 'app://localhost/stage').catch((error) => {
		if (!win.isDestroyed()) logError('stage:load', error);
	});
	return win;
}

export function closeStageWindow() {
	getStageWindow()?.destroy();
}
