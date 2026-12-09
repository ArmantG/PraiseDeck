import { app, BrowserWindow } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEV_URL = process.env['ELECTRON_RENDERER_URL'] ?? 'http://localhost:5173';
const forcePackagedRuntime = process.env['CHURCH_PRESENTATION_FORCE_PACKAGED_RUNTIME'] === '1';
const isDev = !app.isPackaged && !forcePackagedRuntime;

export function createOperatorWindow(): BrowserWindow {
	const win = new BrowserWindow({
		width: 1440,
		height: 900,
		minWidth: 900,
		minHeight: 600,
		show: false,
		title: 'PraiseDeck',
		backgroundColor: '#111317',
		webPreferences: {
			preload: path.join(__dirname, 'preload.cjs'),
			contextIsolation: true,
			nodeIntegration: false,
			sandbox: true
		}
	});

	win.once('ready-to-show', () => {
		win.show();
	});

	if (isDev) {
		win.loadURL(DEV_URL);
	} else {
		win.loadURL('app://localhost/');
	}

	return win;
}
