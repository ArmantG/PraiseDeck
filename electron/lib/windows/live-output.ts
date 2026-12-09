import { app, BrowserWindow, screen, type Display } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { logError } from '../logging';
import { outputState } from '../output-state';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEV_URL = process.env['ELECTRON_RENDERER_URL'] ?? 'http://localhost:5173';
const forcePackagedRuntime = process.env['CHURCH_PRESENTATION_FORCE_PACKAGED_RUNTIME'] === '1';
const isDev = !app.isPackaged && !forcePackagedRuntime;
const DEFAULT_OUTPUT_WIDTH = 1280;
const DEFAULT_OUTPUT_HEIGHT = 720;

let liveWindow: BrowserWindow | null = null;
let htmlFullscreen = false;
let disconnectedDisplayId: number | null = null;

export function buildDisplayLabel(display: Display, allDisplays: Display[]): string {
	const primaryId = screen.getPrimaryDisplay().id;
	if (display.id === primaryId) return 'Primary display';
	const index = allDisplays
		.filter((item) => item.id !== primaryId)
		.findIndex((item) => item.id === display.id);
	return index < 0 ? `Display ${display.id}` : `External display ${index + 2}`;
}

export function getDisconnectedDisplayId() {
	return disconnectedDisplayId;
}

export function hideOutputAfterDisplayLoss(displayId: number) {
	const state = outputState.getState();
	const wasOnDisplay = state.actualDisplayId === displayId;
	if (!wasOnDisplay && state.targetDisplayId !== displayId) return;
	disconnectedDisplayId = displayId;
	if (state.mode === 'live' || state.mode === 'freeze') outputState.setMode('hidden');
	outputState.setDisplayDisconnected(true);
	if (wasOnDisplay) setFullscreen(false);
}

export function syncActualDisplay() {
	const win = getLiveOutputWindow();
	if (!win) return;
	const displays = screen.getAllDisplays();
	const { actualDisplayId: previousId, displayDisconnected } = outputState.getState();
	if (
		previousId !== null &&
		!displays.some((display) => display.id === previousId) &&
		!displayDisconnected
	) {
		hideOutputAfterDisplayLoss(previousId);
	}
	const actual = displays.length > 0 ? screen.getDisplayMatching(win.getBounds()) : null;
	outputState.setActualDisplay(
		actual?.id ?? null,
		actual ? buildDisplayLabel(actual, displays) : null
	);
}

function windowedBoundsForDisplay(display: Display) {
	const { x, y, width, height } = display.bounds;
	const outputWidth = Math.min(DEFAULT_OUTPUT_WIDTH, Math.floor(width * 0.9));
	const outputHeight = Math.min(DEFAULT_OUTPUT_HEIGHT, Math.floor(height * 0.9));

	return {
		x: x + Math.round((width - outputWidth) / 2),
		y: y + Math.round((height - outputHeight) / 2),
		width: outputWidth,
		height: outputHeight
	};
}

function syncFullscreen(win: BrowserWindow) {
	if (liveWindow !== win || win.isDestroyed()) return;
	outputState.setFullscreen(
		htmlFullscreen ||
			win.isFullScreen() ||
			(process.platform === 'darwin' && win.isSimpleFullScreen())
	);
}

export function createLiveOutputWindow(targetDisplay?: Display): BrowserWindow {
	const existing = getLiveOutputWindow();
	if (existing) return existing;

	const display = targetDisplay ?? screen.getPrimaryDisplay();
	const bounds = windowedBoundsForDisplay(display);
	const win = new BrowserWindow({
		...bounds,
		minWidth: 640,
		minHeight: 360,
		show: false,
		title: 'Live Output',
		frame: false,
		fullscreen: false,
		fullscreenable: true,
		autoHideMenuBar: true,
		backgroundColor: '#000000',
		skipTaskbar: false,
		webPreferences: {
			preload: path.join(__dirname, 'live-preload.cjs'),
			contextIsolation: true,
			nodeIntegration: false,
			sandbox: true
		}
	});

	liveWindow = win;
	outputState.setLiveWindow(win);
	syncActualDisplay();
	win.webContents.on('before-input-event', (event, input) => {
		if (
			input.type !== 'keyDown' ||
			input.key !== 'Escape' ||
			htmlFullscreen ||
			!outputState.getState().isFullscreen
		)
			return;
		event.preventDefault();
		setFullscreen(false);
	});

	win.once('ready-to-show', () => {
		win.show();
		syncActualDisplay();
	});
	win.on('move', syncActualDisplay);
	win.on('moved', syncActualDisplay);
	win.on('resize', syncActualDisplay);
	win.on('resized', syncActualDisplay);
	win.on('enter-full-screen', () => syncFullscreen(win));
	win.on('leave-full-screen', () => syncFullscreen(win));
	win.on('enter-html-full-screen', () => {
		htmlFullscreen = true;
		syncFullscreen(win);
	});
	win.on('leave-html-full-screen', () => {
		htmlFullscreen = false;
		syncFullscreen(win);
	});
	win.webContents.on('did-finish-load', () => {
		if (liveWindow === win && !win.isDestroyed()) {
			win.webContents.send('output:stateUpdate', outputState.getState());
		}
	});

	win.once('closed', () => {
		if (liveWindow !== win) return;
		liveWindow = null;
		htmlFullscreen = false;
		outputState.setLiveWindow(null);
	});

	void win.loadURL(isDev ? `${DEV_URL}/live` : 'app://localhost/live').catch((error) => {
		if (!win.isDestroyed()) logError('live-output:load', error);
	});
	return win;
}

export function getLiveOutputWindow(): BrowserWindow | null {
	if (liveWindow && !liveWindow.isDestroyed()) {
		return liveWindow;
	}
	return null;
}

export function closeLiveOutputWindow() {
	getLiveOutputWindow()?.destroy();
}

export function focusLiveOutputWindow() {
	const win = getLiveOutputWindow();
	if (!win) return;
	if (win.isMinimized()) win.restore();
	win.show();
	win.focus();
}

export function moveToDisplay(display: Display) {
	const win = getLiveOutputWindow();
	if (!win) throw new Error('Open the live output window before moving it.');
	const shouldFullscreen = display.id !== screen.getPrimaryDisplay().id;
	setFullscreen(false);
	win.setBounds(shouldFullscreen ? display.bounds : windowedBoundsForDisplay(display));
	if (shouldFullscreen) {
		setFullscreen(true);
	} else {
		win.show();
		win.focus();
	}
	syncActualDisplay();
}

export function setFullscreen(enabled: boolean) {
	const win = getLiveOutputWindow();
	if (!win) return;
	win.setMenuBarVisibility(false);
	if (!enabled && htmlFullscreen) {
		void win.webContents
			.executeJavaScript('document.fullscreenElement && document.exitFullscreen()')
			.catch(() => {});
	}
	if (process.platform === 'darwin') {
		win.setSimpleFullScreen(enabled);
		if (!enabled && win.isFullScreen()) win.setFullScreen(false);
		syncFullscreen(win);
	} else {
		win.setFullScreen(enabled);
	}
}
