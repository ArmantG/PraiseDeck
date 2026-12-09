import https from 'node:https';
import { app } from 'electron';

/** Public GitHub repo that hosts released installers. Override with PRAISEDECK_RELEASES_REPO. */
export const RELEASES_REPO = process.env['PRAISEDECK_RELEASES_REPO'] ?? 'ArmantG/PraiseDeck';

export type ProjectLinkTarget = 'sponsor' | 'paystack' | 'repository';

export const SPONSOR_URL = 'https://github.com/sponsors/ArmantG';
export const PAYSTACK_URL = 'https://paystack.shop/pay/praisedeck';

export function getProjectLinkUrl(target: ProjectLinkTarget, repo = RELEASES_REPO): string | null {
	if (target === 'sponsor') return SPONSOR_URL;
	if (target === 'paystack') return PAYSTACK_URL;
	if (target === 'repository') return `https://github.com/${repo}`;
	return null;
}

export interface UpdateInfo {
	current: string;
	latest: string;
	url: string;
	notes: string;
}

/** Compare dotted numeric versions ("v1.2.3" ok). Returns >0 when a is newer than b. */
export function compareVersions(a: string, b: string): number {
	const parse = (v: string) =>
		v
			.replace(/^v/i, '')
			.split('-')[0]
			.split('.')
			.map((n) => Number.parseInt(n, 10) || 0);
	const pa = parse(a);
	const pb = parse(b);
	for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
		const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
		if (diff !== 0) return diff;
	}
	return 0;
}

export function isReleasePageUrl(url: string, repo = RELEASES_REPO): boolean {
	try {
		const u = new URL(url);
		return (
			u.protocol === 'https:' &&
			u.hostname === 'github.com' &&
			u.pathname.startsWith(`/${repo}/releases`)
		);
	} catch {
		return false;
	}
}

/** Pure: decide from a GitHub "latest release" payload whether an update exists. */
export function updateFromRelease(
	current: string,
	payload: unknown,
	repo = RELEASES_REPO
): UpdateInfo | null {
	if (!payload || typeof payload !== 'object') return null;
	const r = payload as Record<string, unknown>;
	if (r.draft === true || r.prerelease === true) return null;
	if (typeof r.tag_name !== 'string' || typeof r.html_url !== 'string') return null;
	if (!isReleasePageUrl(r.html_url, repo)) return null;
	if (compareVersions(r.tag_name, current) <= 0) return null;
	return {
		current,
		latest: r.tag_name.replace(/^v/i, ''),
		url: r.html_url,
		notes: typeof r.body === 'string' ? r.body.slice(0, 2000) : ''
	};
}

function fetchJson(url: string, timeoutMs = 8000): Promise<unknown> {
	return new Promise((resolve, reject) => {
		const req = https.get(
			url,
			{
				headers: {
					'User-Agent': `PraiseDeck/${app.getVersion()}`,
					Accept: 'application/vnd.github+json'
				},
				timeout: timeoutMs
			},
			(res) => {
				if (res.statusCode !== 200) {
					res.resume();
					reject(new Error(`Release check returned ${res.statusCode}.`));
					return;
				}
				let body = '';
				res.setEncoding('utf8');
				res.on('data', (chunk: string) => {
					body += chunk;
					if (body.length > 500_000) req.destroy(new Error('Release response too large.'));
				});
				res.on('end', () => {
					try {
						resolve(JSON.parse(body));
					} catch (error) {
						reject(error);
					}
				});
			}
		);
		req.on('timeout', () => req.destroy(new Error('Release check timed out.')));
		req.on('error', reject);
	});
}

/** Returns update info, or null when current, offline, or the check fails. Never throws. */
export async function checkForUpdate(): Promise<UpdateInfo | null> {
	try {
		const payload = await fetchJson(
			`https://api.github.com/repos/${RELEASES_REPO}/releases/latest`
		);
		return updateFromRelease(app.getVersion(), payload);
	} catch {
		return null;
	}
}
