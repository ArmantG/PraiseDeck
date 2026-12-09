import type { Slide, SlideGroup, SlideGroupSlide } from '#lib/types.ts';

export const DEFAULT_SLIDE_TEXT_COLOR = '#faf7f2';
export const DEFAULT_SLIDE_FONT_FAMILY = 'Inter, Segoe UI, system-ui, sans-serif';
export const DEFAULT_SLIDE_FONT_SIZE = '3rem';
export const DEFAULT_SLIDE_TEXT_ALIGN = 'center';
export const DEFAULT_SLIDE_PADDING = '72px 88px';

export function slideBodyFromGroupSlide(slide: Pick<SlideGroupSlide, 'title' | 'body'>) {
	return [slide.title, slide.body].filter(Boolean).join('\n\n');
}

export function slidesFromSlideGroup(group: SlideGroup): Slide[] {
	return group.slides.map((slide) => ({
		type: 'text',
		title: slide.title ?? group.name,
		body: slideBodyFromGroupSlide(slide),
		theme: {
			id: slide.theme_id ?? `slide-${slide.id}-theme`,
			name: `${group.name} slide ${slide.sequence_order + 1}`,
			type: 'sermon',
			background_color: slide.background_color,
			background_image_path: slide.background_image_path,
			background_fit: slide.background_fit,
			background_position: slide.background_position,
			background_overlay_opacity: slide.background_overlay_opacity,
			text_color: slide.text_color ?? DEFAULT_SLIDE_TEXT_COLOR,
			font_family: slide.font_family ?? DEFAULT_SLIDE_FONT_FAMILY,
			font_size: slide.font_size ?? DEFAULT_SLIDE_FONT_SIZE,
			text_align: slide.text_align ?? DEFAULT_SLIDE_TEXT_ALIGN,
			padding: slide.padding ?? DEFAULT_SLIDE_PADDING,
			is_default: 0,
			created_at: 0
		}
	}));
}
