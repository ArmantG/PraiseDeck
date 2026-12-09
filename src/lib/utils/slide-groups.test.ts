import { describe, expect, test } from 'vitest';
import type { SlideGroup } from '#lib/types.ts';
import { slidesFromSlideGroup } from './slide-groups';

describe('slide group runtime slides', () => {
	test('preserves per-slide typography and spacing settings', () => {
		const group: SlideGroup = {
			id: 'group-1',
			name: 'Announcements',
			created_at: 1,
			updated_at: 1,
			slides: [
				{
					id: 'slide-1',
					group_id: 'group-1',
					sequence_order: 0,
					layout: 'body',
					title: 'Welcome',
					body: 'Tea after the service',
					background_color: '#08111f',
					background_image_path: '/media/welcome.jpg',
					background_fit: 'contain',
					background_position: 'top',
					background_overlay_opacity: 55,
					text_color: '#f7f2e8',
					font_family: 'Georgia, Cambria, serif',
					font_size: '3.5rem',
					text_align: 'left',
					padding: '96px 120px',
					theme_id: null
				}
			]
		};

		expect(slidesFromSlideGroup(group)[0]).toMatchObject({
			type: 'text',
			title: 'Welcome',
			body: 'Welcome\n\nTea after the service',
			theme: {
				name: 'Announcements slide 1',
				type: 'sermon',
				background_color: '#08111f',
				background_image_path: '/media/welcome.jpg',
				background_fit: 'contain',
				background_position: 'top',
				background_overlay_opacity: 55,
				text_color: '#f7f2e8',
				font_family: 'Georgia, Cambria, serif',
				font_size: '3.5rem',
				text_align: 'left',
				padding: '96px 120px'
			}
		});
	});
});
