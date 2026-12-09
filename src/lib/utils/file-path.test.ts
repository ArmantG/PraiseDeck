import { describe, expect, test } from 'vitest';
import { basenameFromPath, extensionFromPath } from './file-path';

describe('file path utilities', () => {
	test('extracts a POSIX basename', () => {
		expect(basenameFromPath('/Users/church/Videos/welcome.mp4')).toBe('welcome.mp4');
	});

	test('extracts a Windows basename', () => {
		expect(basenameFromPath('C:\\Users\\Church\\Videos\\welcome.mp4')).toBe('welcome.mp4');
	});

	test('extracts extensions case-insensitively', () => {
		expect(extensionFromPath('D:\\Media\\INTRO.MOV')).toBe('mov');
	});
});
