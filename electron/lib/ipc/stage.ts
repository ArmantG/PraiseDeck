import { ipcMain } from 'electron';
import { consumeCrashMarker } from '../logging';
import type { StagePayload, StageSlideText } from '../../../src/lib/types';
import { assertOperatorSender, assertTrustedSender } from './senders';
import {
	closeStageWindow,
	getLastStagePayload,
	isStageWindowOpen,
	openStageWindow,
	publishStage,
	subscribeStageState
} from '../windows/stage';

const MAX_TEXT = 4000;

function cleanText(value: unknown): string | undefined {
	return typeof value === 'string' ? value.slice(0, MAX_TEXT) : undefined;
}

function cleanSlide(value: unknown): StageSlideText | null {
	if (!value || typeof value !== 'object') return null;
	const v = value as Record<string, unknown>;
	return {
		title: cleanText(v['title']),
		body: cleanText(v['body']),
		reference: cleanText(v['reference']),
		sectionLabel: cleanText(v['sectionLabel'])
	};
}

export function registerStageHandlers() {
	const stateSubscriptions = new Map<number, () => void>();

	ipcMain.handle('stage:open', (event) => {
		assertOperatorSender(event);
		openStageWindow();
	});
	ipcMain.handle('stage:close', (event) => {
		assertOperatorSender(event);
		closeStageWindow();
	});
	ipcMain.handle('stage:isOpen', (event) => {
		assertOperatorSender(event);
		return isStageWindowOpen();
	});
	ipcMain.handle('stage:onStateChange', (event) => {
		assertOperatorSender(event);
		const sender = event.sender;
		const id = sender.id;
		stateSubscriptions.get(id)?.();
		const unsubscribe = subscribeStageState((open) => {
			if (!sender.isDestroyed()) {
				sender.send('stage:stateChange', open);
			}
		});
		const cleanup = () => {
			if (stateSubscriptions.get(id) !== cleanup) return;
			stateSubscriptions.delete(id);
			sender.removeListener('destroyed', cleanup);
			unsubscribe();
		};
		stateSubscriptions.set(id, cleanup);
		sender.once('destroyed', cleanup);
	});
	ipcMain.handle('stage:publish', (event, payload: StagePayload | null) => {
		assertOperatorSender(event);
		publishStage(
			payload && typeof payload === 'object'
				? {
						current: cleanSlide(payload.current),
						next: cleanSlide(payload.next),
						serviceName: cleanText(payload.serviceName) ?? ''
					}
				: null
		);
	});
	ipcMain.handle('ops:consumeCrashMarker', (event) => {
		assertOperatorSender(event);
		return consumeCrashMarker();
	});
	ipcMain.handle('stage:getLast', (event) => {
		assertTrustedSender(event);
		return getLastStagePayload();
	});
}
