import { contextBridge, ipcRenderer } from 'electron';
import type { OutputState, StagePayload } from '../src/lib/types';
import type { LiveElectronAPI } from '../src/lib/electron';

const api: LiveElectronAPI = {
	system: {
		isElectron: true,
		platform: process.platform
	},
	output: {
		getState: () => ipcRenderer.invoke('output:getState'),
		onStateChange: (callback) => {
			const handler = (_event: unknown, state: OutputState) => callback(state);
			ipcRenderer.on('output:stateUpdate', handler);
			return () => {
				ipcRenderer.removeListener('output:stateUpdate', handler);
			};
		},
		onMediaControl: (callback) => {
			const handler = (_event: unknown, data: { action: string; value?: number }) =>
				callback(data.action, data.value);
			ipcRenderer.on('output:mediaControl', handler);
			return () => {
				ipcRenderer.removeListener('output:mediaControl', handler);
			};
		},
		mediaStatus: (playback) => ipcRenderer.invoke('output:mediaStatus', playback)
	},
	stage: {
		getLast: () => ipcRenderer.invoke('stage:getLast'),
		onUpdate: (callback) => {
			const handler = (_event: unknown, payload: StagePayload | null) => callback(payload);
			ipcRenderer.on('stage:update', handler);
			return () => {
				ipcRenderer.removeListener('stage:update', handler);
			};
		}
	}
};

contextBridge.exposeInMainWorld('electronAPI', api);
