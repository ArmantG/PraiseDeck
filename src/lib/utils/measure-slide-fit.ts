import { mount, unmount } from 'svelte';
import SlideOutputContent from '#lib/components/SlideOutputContent.svelte';
import type { Slide } from '#lib/types.ts';
import type { SlideTextFit } from './fit-slide-text';
import { projectionFontFamily } from './projection-fonts';

// Use the projection component itself, including its real fonts, margins and Bible footer.
export async function measureSlideFit(slide: Slide, signal: AbortSignal): Promise<SlideTextFit> {
	signal.throwIfAborted();
	const target = document.createElement('div');
	target.setAttribute('aria-hidden', 'true');
	target.inert = true;
	target.dataset.slideFitProbe = '';
	target.style.cssText =
		'position:fixed;left:-20000px;top:0;width:1280px;height:720px;container-type:size;visibility:hidden;pointer-events:none;overflow:hidden';
	document.body.appendChild(target);
	let component: ReturnType<typeof mount> | undefined;
	let cleanup = () => {};
	try {
		return await new Promise<SlideTextFit>((resolve, reject) => {
			const abort = () => reject(new DOMException('Readiness check canceled.', 'AbortError'));
			const timer = setTimeout(
				() =>
					reject(
						new Error(
							'A slide could not be measured. Run checks again with PraiseDeck in the foreground.'
						)
					),
				10_000
			);
			signal.addEventListener('abort', abort, { once: true });
			cleanup = () => {
				clearTimeout(timer);
				signal.removeEventListener('abort', abort);
			};
			void document.fonts
				.load(
					`500 48px ${projectionFontFamily(slide.theme?.font_family, slide.type === 'bible')}`,
					slide.body ?? ''
				)
				.then(() => {
					if (signal.aborted || !target.isConnected) return;
					component = mount(SlideOutputContent, { target, props: { slide, onFit: resolve } });
				})
				.catch(reject);
		});
	} finally {
		cleanup();
		if (component) await unmount(component);
		target.remove();
	}
}
