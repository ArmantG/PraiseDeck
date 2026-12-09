import type { BrowserWindow } from 'electron';
import type { OutputMode, OutputState, Slide } from '../../src/lib/types';

type StateChangeCallback = (state: OutputState) => void;

export class OutputStateManager {
	private state: OutputState = {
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

	private callbacks: Set<StateChangeCallback> = new Set();
	private liveWindow: BrowserWindow | null = null;

	setLiveWindow(win: BrowserWindow | null) {
		if (win && this.liveWindow === win) return;
		this.liveWindow = win;
		this.state.liveWindowOpen = win !== null;
		if (!win) {
			this.state.actualDisplayId = null;
			this.state.actualDisplayLabel = null;
			this.state.isFullscreen = false;
		}
		this.notify();
	}

	getLiveWindow(): BrowserWindow | null {
		return this.liveWindow;
	}

	getState(): OutputState {
		return { ...this.state };
	}

	subscribe(callback: StateChangeCallback): () => void {
		this.callbacks.add(callback);
		return () => this.callbacks.delete(callback);
	}

	goLive(slide: Slide) {
		if (this.state.mode === 'freeze') {
			if (this.state.frozenSlide === null) {
				this.state.frozenSlide = this.state.currentSlide;
			}
		} else {
			this.state.frozenSlide = null;
		}
		this.state.currentSlide = slide;
		if (this.state.mode !== 'freeze') {
			this.state.mode = 'live';
		}
		if (slide.type === 'video' || slide.type === 'audio') {
			this.state.mediaPlayback = { playing: true, currentTime: 0, duration: 0, error: null };
		} else {
			this.state.mediaPlayback = null;
		}
		this.notify();
	}

	setMode(mode: OutputMode) {
		if (mode === 'freeze') {
			this.state.frozenSlide = this.state.currentSlide;
		} else {
			this.state.frozenSlide = null;
		}
		this.state.mode = mode;
		if (mode !== 'live') {
			this.state.mediaPlayback = null;
		}
		this.notify();
	}

	clearLive() {
		this.state.currentSlide = null;
		this.state.frozenSlide = null;
		this.state.mode = 'hidden';
		this.state.mediaPlayback = null;
		this.notify();
	}

	setTargetDisplay(id: number | null, label: string | null) {
		if (id === this.state.targetDisplayId && label === this.state.targetDisplayLabel) return;
		this.state.targetDisplayId = id;
		this.state.targetDisplayLabel = label;
		this.notify();
	}

	setActualDisplay(id: number | null, label: string | null) {
		if (id === this.state.actualDisplayId && label === this.state.actualDisplayLabel) return;
		this.state.actualDisplayId = id;
		this.state.actualDisplayLabel = label;
		this.notify();
	}

	setDisplayDisconnected(disconnected: boolean) {
		if (disconnected === this.state.displayDisconnected) return;
		this.state.displayDisconnected = disconnected;
		this.notify();
	}

	setFullscreen(enabled: boolean) {
		if (enabled === this.state.isFullscreen) return;
		this.state.isFullscreen = enabled;
		this.notify();
	}

	setMediaPlayback(
		playback: {
			playing: boolean;
			currentTime: number;
			duration: number;
			error: string | null;
		} | null
	) {
		this.state.mediaPlayback = playback;
		this.notify();
	}

	private notify() {
		const snapshot = this.getState();
		for (const cb of this.callbacks) {
			cb(snapshot);
		}
		// Broadcast to live output window
		if (
			this.liveWindow &&
			!this.liveWindow.isDestroyed() &&
			!this.liveWindow.webContents.isDestroyed()
		) {
			this.liveWindow.webContents.send('output:stateUpdate', snapshot);
		}
	}
}

export const outputState = new OutputStateManager();
