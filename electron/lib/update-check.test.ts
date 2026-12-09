import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ app: { getVersion: () => '0.0.4' } }));

const {
	compareVersions,
	updateFromRelease,
	isReleasePageUrl,
	getProjectLinkUrl,
	SPONSOR_URL,
	PAYSTACK_URL
} = await import('./update-check');

const repo = 'o/r';
const release = (over: Record<string, unknown> = {}) => ({
	tag_name: 'v0.1.0',
	html_url: 'https://github.com/o/r/releases/tag/v0.1.0',
	body: 'notes',
	...over
});

describe('compareVersions', () => {
	it('orders numerically', () => {
		expect(compareVersions('v0.10.0', '0.9.9')).toBeGreaterThan(0);
		expect(compareVersions('1.0', '1.0.0')).toBe(0);
		expect(compareVersions('0.0.4', '0.0.5')).toBeLessThan(0);
	});
});

describe('updateFromRelease', () => {
	it('reports a newer release', () => {
		expect(updateFromRelease('0.0.4', release(), repo)).toMatchObject({ latest: '0.1.0' });
	});
	it('ignores same, older, draft, prerelease and foreign links', () => {
		expect(updateFromRelease('0.1.0', release(), repo)).toBeNull();
		expect(updateFromRelease('0.0.4', release({ draft: true }), repo)).toBeNull();
		expect(updateFromRelease('0.0.4', release({ prerelease: true }), repo)).toBeNull();
		expect(
			updateFromRelease('0.0.4', release({ html_url: 'https://evil.example/o/r/releases' }), repo)
		).toBeNull();
		expect(updateFromRelease('0.0.4', null, repo)).toBeNull();
	});
});

describe('isReleasePageUrl', () => {
	it('only accepts https github release pages of the repo', () => {
		expect(isReleasePageUrl('https://github.com/o/r/releases/latest', repo)).toBe(true);
		expect(isReleasePageUrl('http://github.com/o/r/releases', repo)).toBe(false);
		expect(isReleasePageUrl('https://github.com/o/other/releases', repo)).toBe(false);
	});
});

describe('getProjectLinkUrl', () => {
	it('returns allowlisted URLs for known targets and null otherwise', () => {
		expect(getProjectLinkUrl('sponsor')).toBe(SPONSOR_URL);
		expect(getProjectLinkUrl('paystack')).toBe(PAYSTACK_URL);
		expect(getProjectLinkUrl('repository', 'o/r')).toBe('https://github.com/o/r');
		expect(getProjectLinkUrl('evil' as never)).toBeNull();
	});
});
