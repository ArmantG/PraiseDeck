import { app, BrowserWindow, protocol } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { createOperatorWindow } from './lib/windows/operator';
import { registerDisplayHandlers } from './lib/ipc/displays';
import { registerOutputHandlers } from './lib/ipc/output';
import { closeLiveOutputWindow } from './lib/windows/live-output';
import { registerStageHandlers } from './lib/ipc/stage';
import { closeStageWindow } from './lib/windows/stage';
import { registerDbHandlers } from './lib/ipc/db';
import { registerMediaHandlers } from './lib/ipc/media';
import { registerOperationHandlers } from './lib/ipc/operations';
import { registerUpdateHandlers } from './lib/ipc/updates';
import { isTrustedRendererUrl } from './lib/ipc/senders';
import { registerProcessLogging } from './lib/logging';
import { allowedMediaFilePath } from './lib/media/access';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BUILD_DIR = path.join(__dirname, '..', '..', 'build');
const forcePackagedRuntime = process.env['CHURCH_PRESENTATION_FORCE_PACKAGED_RUNTIME'] === '1';
const isDev = !app.isPackaged && !forcePackagedRuntime;
const APP_ORIGIN = 'app://localhost';
const CSP =
	"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: local-media:; media-src 'self' local-media:; track-src 'self' local-media:; font-src 'self'; connect-src 'self' local-media:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'";
const ALLOWED_LOCAL_MEDIA_EXTENSIONS = new Set([
	'.mp4',
	'.webm',
	'.mov',
	'.avi',
	'.mkv',
	'.mp3',
	'.wav',
	'.ogg',
	'.m4a',
	'.flac',
	'.png',
	'.jpg',
	'.jpeg',
	'.gif',
	'.bmp',
	'.svg',
	'.webp',
	'.vtt'
]);
const LOCAL_MEDIA_CORS_HEADERS: Record<string, string> = {
	Vary: 'Origin',
	'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
	'Access-Control-Allow-Headers': 'Range, Content-Type',
	'Access-Control-Expose-Headers': 'Accept-Ranges, Content-Length, Content-Range, Content-Type',
	'Cross-Origin-Resource-Policy': 'cross-origin'
};

// MIME types for the custom app:// protocol handler
const MIME_TYPES: Record<string, string> = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.svg': 'image/svg+xml',
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.gif': 'image/gif',
	'.webp': 'image/webp',
	'.mp4': 'video/mp4',
	'.webm': 'video/webm',
	'.mov': 'video/quicktime',
	'.avi': 'video/x-msvideo',
	'.mkv': 'video/x-matroska',
	'.mp3': 'audio/mpeg',
	'.wav': 'audio/wav',
	'.ogg': 'audio/ogg',
	'.m4a': 'audio/mp4',
	'.flac': 'audio/flac',
	'.woff': 'font/woff',
	'.woff2': 'font/woff2; charset=utf-8',
	'.json': 'application/json; charset=utf-8',
	'.map': 'application/json',
	'.txt': 'text/plain; charset=utf-8',
	'.vtt': 'text/vtt; charset=utf-8',
	'.xml': 'application/xml'
};

// Register custom protocols for serving app assets and local media.
// Must be called before app is ready.
protocol.registerSchemesAsPrivileged([
	{
		scheme: 'app',
		privileges: {
			standard: true,
			secure: true,
			supportFetchAPI: true,
			stream: true
		}
	},
	{
		scheme: 'local-media',
		privileges: {
			stream: true,
			supportFetchAPI: true,
			standard: true,
			secure: true,
			corsEnabled: true
		}
	}
]);

// Prevent multiple instances
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
	app.quit();
}

let mainWindow: BrowserWindow | null = null;

function resolveBuildPath(relativePath: string): string {
	const resolvedPath = path.resolve(BUILD_DIR, relativePath);
	const buildRoot = path.resolve(BUILD_DIR);
	if (resolvedPath !== buildRoot && !resolvedPath.startsWith(`${buildRoot}${path.sep}`)) {
		throw new Error('Requested app asset is outside the build directory.');
	}
	return resolvedPath;
}

function appResponse(data: Buffer, contentType: string): Response {
	return new Response(new Uint8Array(data), {
		status: 200,
		headers: {
			'Content-Type': contentType,
			'Content-Security-Policy': CSP
		}
	});
}

function localMediaHeaders(origin: string | null, headers: Record<string, string> = {}) {
	const allowedOrigin = origin ?? APP_ORIGIN;
	return {
		...LOCAL_MEDIA_CORS_HEADERS,
		...(allowedOrigin === APP_ORIGIN ||
		(isDev && /^http:\/\/(?:localhost|127\.0\.0\.1):\d+$/.test(allowedOrigin))
			? { 'Access-Control-Allow-Origin': allowedOrigin }
			: {}),
		...headers
	};
}

type ByteRange = { start: number; end: number };

function parseByteRange(rangeHeader: string | null, size: number): ByteRange | null | 'invalid' {
	if (!rangeHeader) return null;
	const match = rangeHeader.match(/^bytes=(\d*)-(\d*)$/);
	if (!match) return 'invalid';

	const [, startText, endText] = match;
	if (!startText && !endText) return 'invalid';

	let start: number;
	let end: number;
	if (!startText) {
		const suffixLength = Number(endText);
		if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) return 'invalid';
		start = Math.max(0, size - suffixLength);
		end = size - 1;
	} else {
		start = Number(startText);
		end = endText ? Number(endText) : size - 1;
	}

	if (
		!Number.isSafeInteger(start) ||
		!Number.isSafeInteger(end) ||
		start < 0 ||
		end < start ||
		start >= size
	) {
		return 'invalid';
	}

	return { start, end: Math.min(end, size - 1) };
}

function localMediaResponse(
	filePath: string,
	ext: string,
	size: number,
	request: Request
): Response {
	const origin = request.headers.get('origin');
	const range = parseByteRange(request.headers.get('range'), size);
	if (range === 'invalid') {
		return new Response(null, {
			status: 416,
			headers: localMediaHeaders(origin, { 'Content-Range': `bytes */${size}` })
		});
	}

	const start = range?.start ?? 0;
	const end = range?.end ?? size - 1;
	const headers = localMediaHeaders(origin, {
		'Accept-Ranges': 'bytes',
		'Content-Length': String(end - start + 1),
		'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
		...(range ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {})
	});
	const status = range ? 206 : 200;
	if (request.method === 'HEAD' || size === 0) return new Response(null, { status, headers });

	const body = Readable.toWeb(fs.createReadStream(filePath, { start, end })) as unknown as BodyInit;
	return new Response(body, { status, headers });
}

function filePathFromLocalMediaUrl(requestUrl: string): string | null {
	try {
		const url = new URL(requestUrl);
		if (url.protocol !== 'local-media:' || url.host !== 'file' || url.username || url.password)
			return null;
		return decodeURIComponent(url.pathname.slice(1));
	} catch {
		return null;
	}
}

app.on('second-instance', () => {
	if (mainWindow) {
		if (mainWindow.isMinimized()) mainWindow.restore();
		mainWindow.focus();
	}
});

app.whenReady().then(() => {
	registerProcessLogging();

	if (typeof protocol.handle !== 'function') {
		// Electron 22 uses callback protocols and has no WHATWG Response global.
		if (!isDev)
			protocol.registerBufferProtocol('app', async (request, callback) => {
				try {
					const relative =
						decodeURIComponent(new URL(request.url).pathname).replace(/^\//, '') || 'index.html';
					let absolute = resolveBuildPath(relative);
					let data: Buffer;
					try {
						data = await fs.promises.readFile(absolute);
					} catch (error) {
						if (path.extname(relative)) throw error;
						absolute = resolveBuildPath('index.html');
						data = await fs.promises.readFile(absolute);
					}
					const contentType = MIME_TYPES[path.extname(absolute)] || 'application/octet-stream';
					const [mimeType] = contentType.split(';');
					callback({
						statusCode: 200,
						data,
						mimeType: mimeType.trim(),
						charset: contentType.includes('utf-8') ? 'utf-8' : undefined,
						headers: { 'Content-Security-Policy': CSP }
					});
				} catch {
					callback({ statusCode: 404, data: Buffer.from('Not Found') });
				}
			});
		protocol.registerStreamProtocol('local-media', async (request, callback) => {
			const origin = request.headers.Origin ?? request.headers.origin ?? null;
			const empty = (statusCode: number, headers: Record<string, string> = {}) =>
				callback({
					statusCode,
					headers: localMediaHeaders(origin, headers),
					data: Readable.from([])
				});
			if (request.method === 'OPTIONS') return empty(204);
			try {
				const requestedPath = filePathFromLocalMediaUrl(request.url);
				if (requestedPath === null) return empty(400);
				const filePath = allowedMediaFilePath(requestedPath);
				if (!filePath) return empty(403);
				const ext = path.extname(requestedPath).toLowerCase();
				if (!ALLOWED_LOCAL_MEDIA_EXTENSIONS.has(ext)) return empty(415);
				const stat = await fs.promises.stat(filePath);
				if (!stat.isFile()) return empty(403);
				const range = parseByteRange(
					request.headers.Range ?? request.headers.range ?? null,
					stat.size
				);
				if (range === 'invalid') return empty(416, { 'Content-Range': `bytes */${stat.size}` });
				const start = range?.start ?? 0;
				const end = range?.end ?? stat.size - 1;
				callback({
					statusCode: range ? 206 : 200,
					headers: localMediaHeaders(origin, {
						'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
						'Accept-Ranges': 'bytes',
						'Content-Length': String(Math.max(0, end - start + 1)),
						...(range ? { 'Content-Range': `bytes ${start}-${end}/${stat.size}` } : {})
					}),
					data:
						request.method === 'HEAD' || stat.size === 0
							? Readable.from([])
							: fs.createReadStream(filePath, { start, end })
				});
			} catch {
				empty(404);
			}
		});
	} else {
		// Handle the app protocol: app:///index.html and SPA routes like app://localhost/live.
		// Uses fs.readFile + explicit Content-Type to ensure ES modules load.
		if (!isDev) {
			protocol.handle('app', async (request) => {
				try {
					const url = new URL(request.url);
					let relativePath = url.pathname;
					if (relativePath === '/' || relativePath === '') {
						relativePath = '/index.html';
					}
					if (relativePath.startsWith('/')) {
						relativePath = relativePath.slice(1);
					}
					let absolutePath = resolveBuildPath(relativePath);
					let data: Buffer;
					try {
						data = await fs.promises.readFile(absolutePath);
					} catch (err) {
						if (path.extname(relativePath)) throw err;
						absolutePath = resolveBuildPath('index.html');
						data = await fs.promises.readFile(absolutePath);
					}
					const ext = path.extname(absolutePath).toLowerCase();
					const contentType = MIME_TYPES[ext] || 'application/octet-stream';
					return appResponse(data, contentType);
				} catch {
					return new Response('Not Found', { status: 404 });
				}
			});
		}

		// Handle the local-media protocol: local-media://file/<encoded absolute path>
		protocol.handle('local-media', async (request) => {
			const origin = request.headers.get('origin');
			const empty = (status: number) =>
				new Response(null, { status, headers: localMediaHeaders(origin) });
			if (request.method === 'OPTIONS') return empty(204);
			const requestedPath = filePathFromLocalMediaUrl(request.url);
			if (requestedPath === null) return empty(400);
			const filePath = allowedMediaFilePath(requestedPath);
			if (!filePath) return empty(403);
			const ext = path.extname(requestedPath).toLowerCase();
			if (!ALLOWED_LOCAL_MEDIA_EXTENSIONS.has(ext)) return empty(415);
			try {
				const stat = await fs.promises.stat(filePath);
				if (!stat.isFile()) return empty(403);
				return localMediaResponse(filePath, ext, stat.size, request);
			} catch {
				return empty(404);
			}
		});
	}

	// Register all IPC handlers
	registerDisplayHandlers();
	registerOutputHandlers();
	registerStageHandlers();
	registerDbHandlers();
	registerMediaHandlers();
	registerOperationHandlers();
	registerUpdateHandlers();

	// Create the operator window
	mainWindow = createOperatorWindow();

	// macOS: re-create window when dock icon is clicked
	app.on('activate', () => {
		if (BrowserWindow.getAllWindows().length === 0) {
			mainWindow = createOperatorWindow();
		}
	});
});

// Quit when all windows are closed (except on macOS)
app.on('browser-window-created', (_event, win) => {
	win.once('closed', () => {
		if (win === mainWindow) {
			mainWindow = null;
			closeLiveOutputWindow();
			closeStageWindow();
		}
	});
});
app.on('window-all-closed', () => {
	if (process.platform !== 'darwin') {
		app.quit();
	}
});

// Security: prevent new window creation from renderer
app.on('web-contents-created', (_event, contents) => {
	contents.on('will-attach-webview', (event) => event.preventDefault());
	const guardNavigation = (event: Electron.Event, url: string) => {
		if (!isTrustedRendererUrl(url)) event.preventDefault();
	};
	contents.on('will-navigate', guardNavigation);
	contents.on('will-redirect', guardNavigation);
	contents.setWindowOpenHandler(({ url }) => {
		console.warn('Blocked window.open:', url);
		return { action: 'deny' };
	});
});
