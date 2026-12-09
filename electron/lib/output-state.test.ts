import { describe, expect, it } from 'vitest';
import { OutputStateManager } from './output-state';
import type { Slide } from '../../src/lib/types';

function textSlide(title: string): Slide {
	return { type: 'text', title, body: title };
}

describe('OutputStateManager freeze mode', () => {
	it('keeps target and disconnect state when closing the actual output window', () => {
		const manager = new OutputStateManager();
		expect(manager.getState()).toMatchObject({
			actualDisplayId: null,
			actualDisplayLabel: null,
			displayDisconnected: false
		});
		manager.setTargetDisplay(2, 'Projector');
		manager.setActualDisplay(1, 'Primary');
		manager.setFullscreen(true);
		manager.setDisplayDisconnected(true);
		expect(manager.getState()).toMatchObject({
			actualDisplayId: 1,
			actualDisplayLabel: 'Primary',
			displayDisconnected: true
		});
		manager.setLiveWindow(null);
		expect(manager.getState()).toMatchObject({
			targetDisplayId: 2,
			targetDisplayLabel: 'Projector',
			actualDisplayId: null,
			actualDisplayLabel: null,
			displayDisconnected: true,
			isFullscreen: false
		});
	});

	it('keeps the output frozen while the operator advances live state', () => {
		expect.hasAssertions();

		const manager = new OutputStateManager();
		const firstSlide = textSlide('First');
		const secondSlide = textSlide('Second');
		const thirdSlide = textSlide('Third');

		manager.goLive(firstSlide);
		manager.setMode('freeze');
		manager.goLive(secondSlide);

		expect(manager.getState().mode).toBe('freeze');
		expect(manager.getState().currentSlide).toEqual(secondSlide);
		expect(manager.getState().frozenSlide).toEqual(firstSlide);

		manager.goLive(thirdSlide);

		expect(manager.getState().mode).toBe('freeze');
		expect(manager.getState().currentSlide).toEqual(thirdSlide);
		expect(manager.getState().frozenSlide).toEqual(firstSlide);
	});

	it('clears the frozen slide after leaving freeze mode', () => {
		expect.hasAssertions();

		const manager = new OutputStateManager();
		const firstSlide = textSlide('First');
		const secondSlide = textSlide('Second');

		manager.goLive(firstSlide);
		manager.setMode('freeze');
		manager.goLive(secondSlide);
		manager.setMode('live');

		expect(manager.getState().mode).toBe('live');
		expect(manager.getState().currentSlide).toEqual(secondSlide);
		expect(manager.getState().frozenSlide).toBeNull();
	});

	it('resumes normal live advancement after unfreezing', () => {
		expect.hasAssertions();

		const manager = new OutputStateManager();
		const firstSlide = textSlide('First');
		const secondSlide = textSlide('Second');
		const thirdSlide = textSlide('Third');

		manager.goLive(firstSlide);
		manager.setMode('freeze');
		manager.goLive(secondSlide);
		manager.setMode('live');
		manager.goLive(thirdSlide);

		expect(manager.getState().mode).toBe('live');
		expect(manager.getState().currentSlide).toEqual(thirdSlide);
		expect(manager.getState().frozenSlide).toBeNull();
	});
});
