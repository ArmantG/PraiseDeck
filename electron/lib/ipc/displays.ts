import crypto from 'node:crypto';
import { ipcMain, screen } from 'electron';
import type { DisplayInfo } from '../../../src/lib/types';
import { outputState } from '../output-state';
import {
	buildDisplayLabel,
	getDisconnectedDisplayId,
	hideOutputAfterDisplayLoss,
	moveToDisplay,
	setFullscreen,
	syncActualDisplay
} from '../windows/live-output';
import { getRawDb, initDatabase } from '../db';
import { assertOperatorSender } from './senders';
import { requiredBoolean, requiredInteger } from './validation';

type DisplayPreference = {
	display_id: number | null;
	display_label: string | null;
	bounds_x: number | null;
	bounds_y: number | null;
	bounds_width: number | null;
	bounds_height: number | null;
};

let preference: DisplayPreference | undefined;
let watchingDisplays = false;

function rawDb() {
	initDatabase();
	return getRawDb();
}

function persistDisplayPreference(display: Electron.Display, label: string, isFullscreen: boolean) {
	const db = rawDb();
	db.transaction(() => {
		db.prepare('DELETE FROM output_display_preferences').run();
		db.prepare(
			`INSERT INTO output_display_preferences
			 (id, display_label, display_id, bounds_x, bounds_y, bounds_width, bounds_height, is_fullscreen, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
		).run(
			crypto.randomUUID(),
			label,
			display.id,
			display.bounds.x,
			display.bounds.y,
			display.bounds.width,
			display.bounds.height,
			isFullscreen ? 1 : 0,
			Date.now()
		);
	})();
	preference = {
		display_id: display.id,
		display_label: label,
		bounds_x: display.bounds.x,
		bounds_y: display.bounds.y,
		bounds_width: display.bounds.width,
		bounds_height: display.bounds.height
	};
}

function matchesSavedBounds(display: Electron.Display) {
	return (
		preference &&
		display.bounds.x === preference.bounds_x &&
		display.bounds.y === preference.bounds_y &&
		display.bounds.width === preference.bounds_width &&
		display.bounds.height === preference.bounds_height
	);
}

function restoreDisplayPreference() {
	preference = rawDb()
		.prepare(
			`SELECT display_label, display_id, bounds_x, bounds_y, bounds_width, bounds_height
		 FROM output_display_preferences ORDER BY updated_at DESC LIMIT 1`
		)
		.get() as DisplayPreference | undefined;
	if (!preference) return;

	const displays = screen.getAllDisplays();
	const target =
		displays.find((display) => display.id === preference?.display_id) ??
		displays.find(matchesSavedBounds);
	if (target) {
		outputState.setTargetDisplay(target.id, buildDisplayLabel(target, displays));
	} else {
		outputState.setTargetDisplay(preference.display_id, preference.display_label);
		outputState.setDisplayDisconnected(true);
	}
}

function refreshDisplayLabels() {
	const displays = screen.getAllDisplays();
	const target = displays.find((display) => display.id === outputState.getState().targetDisplayId);
	if (target) outputState.setTargetDisplay(target.id, buildDisplayLabel(target, displays));
	syncActualDisplay();
}

function watchDisplays() {
	if (watchingDisplays) return;
	watchingDisplays = true;
	screen.on('display-removed', (_event, display) => {
		hideOutputAfterDisplayLoss(display.id);
		refreshDisplayLabels();
	});
	screen.on('display-added', (_event, display) => {
		const state = outputState.getState();
		if (state.displayDisconnected) {
			const displays = screen.getAllDisplays();
			const targetConnected = displays.some((candidate) => candidate.id === state.targetDisplayId);
			const targetReturned =
				display.id === state.targetDisplayId ||
				(!targetConnected &&
					(display.id === preference?.display_id || matchesSavedBounds(display)));
			const actualReturned =
				display.id === getDisconnectedDisplayId() &&
				(state.targetDisplayId === null || targetConnected);
			if (targetReturned)
				outputState.setTargetDisplay(display.id, buildDisplayLabel(display, displays));
			if (targetReturned || actualReturned) outputState.setDisplayDisconnected(false);
		}
		refreshDisplayLabels();
	});
	screen.on('display-metrics-changed', refreshDisplayLabels);
}

export function registerDisplayHandlers() {
	restoreDisplayPreference();
	watchDisplays();

	ipcMain.handle('displays:getAll', (event): DisplayInfo[] => {
		assertOperatorSender(event);
		const all = screen.getAllDisplays();
		return all.map((d) => ({
			id: d.id,
			label: buildDisplayLabel(d, all),
			isPrimary: d.id === screen.getPrimaryDisplay().id,
			isInternal: d.internal ?? false,
			bounds: { x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height },
			scaleFactor: d.scaleFactor
		}));
	});

	ipcMain.handle('displays:select', (event, id: number) => {
		assertOperatorSender(event);
		const displayId = requiredInteger(id, 'Display id');
		const all = screen.getAllDisplays();
		const target = all.find((display) => display.id === displayId);
		if (!target)
			throw new Error('That display is no longer connected. Choose a connected display.');
		const label = buildDisplayLabel(target, all);
		persistDisplayPreference(target, label, false);
		outputState.setTargetDisplay(displayId, label);
		outputState.setDisplayDisconnected(false);
	});

	ipcMain.handle('displays:moveOutput', (event, id: number) => {
		assertOperatorSender(event);
		const displayId = requiredInteger(id, 'Display id');
		const all = screen.getAllDisplays();
		const target = all.find((display) => display.id === displayId);
		if (!target)
			throw new Error('That display is no longer connected. Choose a connected display.');
		moveToDisplay(target);
		const label = buildDisplayLabel(target, all);
		outputState.setTargetDisplay(displayId, label);
		outputState.setDisplayDisconnected(false);
		persistDisplayPreference(target, label, outputState.getState().isFullscreen);
	});

	ipcMain.handle('displays:setFullscreen', (event, enabled: boolean) => {
		assertOperatorSender(event);
		setFullscreen(requiredBoolean(enabled, 'Fullscreen setting'));
	});

	ipcMain.handle('displays:testPattern', (event, enabled: boolean) => {
		assertOperatorSender(event);
		if (requiredBoolean(enabled, 'Test pattern setting')) {
			outputState.setMode('test-pattern');
		} else {
			outputState.setMode('hidden');
		}
	});
}
