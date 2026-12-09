import { describe, expect, test } from 'vitest';
import { toMediaUrl } from './media-url';

describe('media URLs', () => {
	test('encodes POSIX file paths', () => {
		expect(toMediaUrl('/Users/church/media/welcome video.mp4')).toBe(
			'local-media://file/%2FUsers%2Fchurch%2Fmedia%2Fwelcome%20video.mp4'
		);
	});

	test('encodes Windows file paths without treating backslashes as URL escapes', () => {
		expect(toMediaUrl('C:\\Church Media\\welcome.mp4')).toBe(
			'local-media://file/C%3A%5CChurch%20Media%5Cwelcome.mp4'
		);
	});
});
