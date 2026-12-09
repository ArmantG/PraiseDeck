import { expect, test } from 'vitest';
import { colorContrast } from './color-contrast';

test('measures solid slide colors in either order, including short hex', () => {
	expect(colorContrast('#000', '#FFFFFF')).toBe(21);
	expect(colorContrast('#fff', '#000000')).toBe(21);
	expect(colorContrast('#243330', '#243330')).toBe(1);
});

test('leaves unknown and translucent color values unmeasured', () => {
	expect(colorContrast('rgba(255, 255, 255, 0.5)', '#000')).toBeNull();
	expect(colorContrast('#fff8', '#151217')).toBeNull();
	expect(colorContrast('#faf7f2', null)).toBeNull();
});
