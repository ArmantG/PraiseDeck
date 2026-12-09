import { assertOperatorSender, assertTrustedSender } from './senders';
import { ipcMain, screen } from 'electron';
import type { OutputMode, OutputState, Slide } from '../../../src/lib/types';
import { outputState } from '../output-state';
import { allowMediaPath } from '../media/access';
import {
	createLiveOutputWindow,
	closeLiveOutputWindow,
	focusLiveOutputWindow,
	getLiveOutputWindow
} from '../windows/live-output';
import {
	validatedMediaControlAction,
	validatedMediaPlayback,
	validatedOutputMode,
	validatedSlide
} from './validation';

type IpcMainInvokeHandler = Parameters<typeof ipcMain.handle>[1];

export function registerOutputHandlers() {
	const subscriptions = new Map<number, () => void>();
	const getState: IpcMainInvokeHandler = (event) => {
		assertTrustedSender(event);
		return Promise.resolve(outputState.getState());
	};

	const onStateChange: IpcMainInvokeHandler = (event) => {
		assertTrustedSender(event);
		const sender = event.sender;
		const id = sender.id;
		subscriptions.get(id)?.();
		if (id === getLiveOutputWindow()?.webContents.id) return;
		const unsubscribe = outputState.subscribe((state) => {
			if (!sender.isDestroyed()) {
				sender.send('output:stateUpdate', state);
			}
		});
		const cleanup = () => {
			if (subscriptions.get(id) !== cleanup) return;
			subscriptions.delete(id);
			sender.removeListener('destroyed', cleanup);
			unsubscribe();
		};
		subscriptions.set(id, cleanup);
		sender.once('destroyed', cleanup);
	};

	const goLive: IpcMainInvokeHandler = (event, slide: Slide) => {
		assertOperatorSender(event);
		const safeSlide = validatedSlide(slide);
		allowMediaPath(safeSlide.filePath);
		allowMediaPath(safeSlide.subtitlePath);
		allowMediaPath(safeSlide.theme?.background_image_path);
		outputState.goLive(safeSlide);
		return Promise.resolve();
	};

	const setMode: IpcMainInvokeHandler = (event, mode: OutputMode) => {
		assertOperatorSender(event);
		outputState.setMode(validatedOutputMode(mode));
		return Promise.resolve();
	};

	const clearLive: IpcMainInvokeHandler = (event) => {
		assertOperatorSender(event);
		outputState.clearLive();
		return Promise.resolve();
	};

	const openWindow: IpcMainInvokeHandler = (event) => {
		assertOperatorSender(event);
		const targetDisplayId = outputState.getState().targetDisplayId;
		const targetDisplay =
			targetDisplayId === null
				? undefined
				: screen.getAllDisplays().find((display) => display.id === targetDisplayId);
		createLiveOutputWindow(targetDisplay);
		focusLiveOutputWindow();
		return Promise.resolve();
	};

	const focusWindow: IpcMainInvokeHandler = (event) => {
		assertOperatorSender(event);
		focusLiveOutputWindow();
		return Promise.resolve();
	};

	const closeWindow: IpcMainInvokeHandler = (event) => {
		assertOperatorSender(event);
		closeLiveOutputWindow();
		return Promise.resolve();
	};

	const mediaControl: IpcMainInvokeHandler = (event, action: string, value?: number) => {
		assertOperatorSender(event);
		const safeAction = validatedMediaControlAction(action);
		// Forward media control to live output window via its webContents
		const win = outputState.getLiveWindow();
		if (win && !win.isDestroyed()) {
			win.webContents.send('output:mediaControl', { action: safeAction, value });
		}
		return Promise.resolve();
	};

	const mediaStatus: IpcMainInvokeHandler = (event, playback: OutputState['mediaPlayback']) => {
		assertTrustedSender(event);
		outputState.setMediaPlayback(validatedMediaPlayback(playback));
		return Promise.resolve();
	};

	ipcMain.handle('output:getState', getState);
	ipcMain.handle('output:onStateChange', onStateChange);
	ipcMain.handle('output:goLive', goLive);
	ipcMain.handle('output:setMode', setMode);
	ipcMain.handle('output:clearLive', clearLive);
	ipcMain.handle('output:openWindow', openWindow);
	ipcMain.handle('output:focusWindow', focusWindow);
	ipcMain.handle('output:closeWindow', closeWindow);
	ipcMain.handle('output:mediaControl', mediaControl);
	ipcMain.handle('output:mediaStatus', mediaStatus);
}
