import { app, type IpcMainInvokeEvent } from 'electron';

export function isTrustedRendererUrl(rawUrl: string): boolean {
	try {
		const url = new URL(rawUrl);
		if (url.username || url.password) return false;
		if (url.protocol === 'app:') return url.host === 'localhost';
		if (app.isPackaged || process.env['CHURCH_PRESENTATION_FORCE_PACKAGED_RUNTIME'] === '1')
			return false;
		const devUrl = new URL(process.env['ELECTRON_RENDERER_URL'] ?? 'http://localhost:5173');
		return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === devUrl.origin;
	} catch {
		return false;
	}
}

export function assertTrustedSender(event: IpcMainInvokeEvent): void {
	const rawUrl = event.senderFrame?.url || event.sender.getURL();
	if (!isTrustedRendererUrl(rawUrl)) throw new Error('Blocked request from an untrusted renderer.');
}

export function assertOperatorSender(event: IpcMainInvokeEvent): void {
	assertTrustedSender(event);
	const rawUrl = event.senderFrame?.url || event.sender.getURL();
	const url = new URL(rawUrl);
	const route = url.pathname.replace(/\/+$/u, '');
	if (route === '/live' || route === '/stage') {
		throw new Error('That operation is not available from the live output window.');
	}
}
