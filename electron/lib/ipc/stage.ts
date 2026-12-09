import { ipcMain } from 'electron';
import { consumeCrashMarker } from '../logging';
import type { StagePayload, StageSlideText } from '../../../src/lib/types';
import { assertOperatorSender, assertTrustedSender } from './senders';
import {
	closeStageWindow,
	getLastStagePayload,
	openStageWindow,
	publishStage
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
	ipcMain.handle('stage:open', (event) => {
		assertOperatorSender(event);
		openStageWindow();
	});
	ipcMain.handle('stage:close', (event) => {
		assertOperatorSender(event);
		closeStageWindow();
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
