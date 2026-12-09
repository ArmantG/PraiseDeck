import {
	BrowserWindow,
	dialog,
	ipcMain,
	type IpcMainInvokeEvent,
	type OpenDialogOptions
} from 'electron';
import { allowMediaPath } from '../media/access';
import { assertOperatorSender } from './senders';

export type FilePickerKind = 'media' | 'bibleXml';

export function registerMediaHandlers() {
	ipcMain.handle(
		'media:pickFile',
		async (
			event: IpcMainInvokeEvent,
			options?: { kind?: FilePickerKind; filters?: { name: string; extensions: string[] }[] }
		) => {
			assertOperatorSender(event);
			const parent = BrowserWindow.fromWebContents(event.sender);
			const kind = options?.kind ?? 'media';
			const pickerOptions: OpenDialogOptions = {
				title: kind === 'bibleXml' ? 'Choose Bible XML file' : 'Choose media file',
				properties: ['openFile'],
				filters: options?.filters ?? [
					{
						name: 'Media',
						extensions: [
							'mp4',
							'webm',
							'mov',
							'mp3',
							'wav',
							'ogg',
							'png',
							'jpg',
							'jpeg',
							'gif',
							'bmp',
							'svg',
							'webp'
						]
					},
					{ name: 'Video', extensions: ['mp4', 'webm', 'mov', 'avi', 'mkv'] },
					{ name: 'Audio', extensions: ['mp3', 'wav', 'ogg', 'm4a', 'flac'] },
					{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'bmp', 'svg', 'webp'] },
					{ name: 'All Files', extensions: ['*'] }
				]
			};
			const result = parent
				? await dialog.showOpenDialog(parent, pickerOptions)
				: await dialog.showOpenDialog(pickerOptions);

			if (result.canceled || result.filePaths.length === 0) {
				return null;
			}
			const filePath = result.filePaths[0];
			if (kind === 'media') allowMediaPath(filePath);
			return filePath;
		}
	);
}
