import { tryElectron } from '#lib/electron.ts';
import type { OutputMode, OutputState, Slide } from '#lib/types.ts';
import { cloneSlideForIpc } from '#lib/utils/ipc-slide.ts';

const defaultState: OutputState = {
	mode: 'hidden',
	currentSlide: null,
	frozenSlide: null,
	liveWindowOpen: false,
	targetDisplayId: null,
	targetDisplayLabel: null,
	actualDisplayId: null,
	actualDisplayLabel: null,
	displayDisconnected: false,
	isFullscreen: false,
	mediaPlayback: null
};

class OutputStore {
	state = $state<OutputState>({ ...defaultState });
	private unsub: (() => void) | null = null;
	private initialized = false;
	private initPromise: Promise<void> | null = null;
	private stateRevision = 0;

	init(): Promise<void> {
		if (this.initPromise) return this.initPromise;
		if (this.initialized) return Promise.resolve();

		const api = tryElectron();
		if (!api) return Promise.resolve();

		const pending = Promise.resolve()
			.then(async () => {
				if (this.initPromise !== pending) return;
				this.unsub = api.output.onStateChange((newState) => {
					this.stateRevision++;
					this.state = newState;
				});
				await this.refreshState();
				if (this.initPromise === pending) this.initialized = true;
			})
			.catch((error) => {
				if (this.initPromise === pending) {
					this.destroy();
					console.error('Could not initialize live output state.', error);
				}
			})
			.finally(() => {
				if (this.initPromise === pending) this.initPromise = null;
			});
		this.initPromise = pending;
		return pending;
	}

	async goLive(slide: Slide) {
		const api = tryElectron();
		if (!api) throw new Error('Open the desktop app to send slides live.');
		await api.output.goLive(cloneSlideForIpc(slide));
	}

	async setMode(mode: OutputMode) {
		const api = tryElectron();
		if (!api) return;
		await api.output.setMode(mode);
		await this.refreshState();
	}

	async clearLive() {
		const api = tryElectron();
		if (!api) return;
		await api.output.clearLive();
		await this.refreshState();
	}

	async openWindow() {
		const api = tryElectron();
		if (!api) return;
		await api.output.openWindow();
		await this.refreshState();
	}

	async focusWindow() {
		const api = tryElectron();
		if (!api) return;
		await api.output.focusWindow();
		await this.refreshState();
	}

	async closeWindow() {
		const api = tryElectron();
		if (!api) return;
		await api.output.closeWindow();
		await this.refreshState();
	}

	async refreshState() {
		const api = tryElectron();
		if (!api) return;
		const revision = ++this.stateRevision;
		const state = await api.output.getState();
		if (revision === this.stateRevision) this.state = state;
	}

	async mediaControl(action: 'play' | 'pause' | 'stop' | 'seek', value?: number) {
		const api = tryElectron();
		if (!api) return;
		await api.output.mediaControl(action, value);
	}

	destroy() {
		this.unsub?.();
		this.unsub = null;
		this.initialized = false;
		this.initPromise = null;
		this.stateRevision++;
	}
}

export const outputStore = new OutputStore();
