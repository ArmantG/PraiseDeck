import { ipcMain, shell } from 'electron';
import { assertOperatorSender } from './senders';
import { checkForUpdate, isReleasePageUrl, type UpdateInfo } from '../update-check';

export function registerUpdateHandlers() {
	ipcMain.handle('updates:check', async (event): Promise<UpdateInfo | null> => {
		assertOperatorSender(event);
		return checkForUpdate();
	});

	ipcMain.handle('updates:openDownload', async (event, url: string): Promise<void> => {
		assertOperatorSender(event);
		if (typeof url !== 'string' || !isReleasePageUrl(url))
			throw new Error('Invalid download link.');
		await shell.openExternal(url);
	});
}
