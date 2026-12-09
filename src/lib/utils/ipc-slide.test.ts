import { describe, expect, test } from 'vitest';
import type { Slide, Theme } from '#lib/types.ts';
import { cloneSlideForIpc } from './ipc-slide';

describe('live output IPC slides', () => {
	test('converts proxy-backed lyric theme slides into structured-cloneable payloads', () => {
		const theme: Theme = {
			id: 'theme-1',
			name: 'Classic lyrics',
			type: 'lyrics',
			background_color: '#111111',
			background_image_path: null,
			background_fit: 'cover',
			background_position: 'center',
			background_overlay_opacity: 35,
			text_color: '#ffffff',
			font_family: 'Inter, sans-serif',
			font_size: '3rem',
			text_align: 'center',
			padding: '72px 88px',
			is_default: 1,
			created_at: 1
		};
		const proxiedTheme = new Proxy(theme, {});
		const proxiedSlide = new Proxy<Slide>(
			{
				type: 'text',
				title: 'Holy, Holy, Holy',
				body: 'Holy, holy, holy!\nLord God Almighty!',
				theme: proxiedTheme
			},
			{}
		);

		expect(() => structuredClone(proxiedSlide)).toThrow();

		const cloned = cloneSlideForIpc(proxiedSlide);

		expect(() => structuredClone(cloned)).not.toThrow();
		expect(cloned).toMatchObject({
			type: 'text',
			title: 'Holy, Holy, Holy',
			body: 'Holy, holy, holy!\nLord God Almighty!',
			theme
		});
		expect(cloned).not.toBe(proxiedSlide);
		expect(cloned.theme).not.toBe(proxiedTheme);
	});
});
