import { contextBridge, ipcRenderer } from 'electron';
import type { ElectronAPI } from '../src/lib/electron';

const api: ElectronAPI = {
	system: {
		isElectron: true,
		platform: process.platform
	},

	displays: {
		getAll: () => ipcRenderer.invoke('displays:getAll'),
		select: (id: number) => ipcRenderer.invoke('displays:select', id),
		moveOutput: (id: number) => ipcRenderer.invoke('displays:moveOutput', id),
		setFullscreen: (enabled: boolean) => ipcRenderer.invoke('displays:setFullscreen', enabled),
		testPattern: (enabled: boolean) => ipcRenderer.invoke('displays:testPattern', enabled)
	},

	output: {
		getState: () => ipcRenderer.invoke('output:getState'),
		onStateChange: (callback) => {
			const handler = (_event: unknown, state: Parameters<typeof callback>[0]) => callback(state);
			ipcRenderer.on('output:stateUpdate', handler);
			// Also trigger the main process to start sending updates
			void ipcRenderer.invoke('output:onStateChange').catch((error) => {
				console.error('Could not subscribe to live output state.', error);
			});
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
		goLive: (slide) => ipcRenderer.invoke('output:goLive', slide),
		setMode: (mode) => ipcRenderer.invoke('output:setMode', mode),
		clearLive: () => ipcRenderer.invoke('output:clearLive'),
		openWindow: () => ipcRenderer.invoke('output:openWindow'),
		focusWindow: () => ipcRenderer.invoke('output:focusWindow'),
		closeWindow: () => ipcRenderer.invoke('output:closeWindow'),
		mediaControl: (action, value) => ipcRenderer.invoke('output:mediaControl', action, value),
		mediaStatus: (playback) => ipcRenderer.invoke('output:mediaStatus', playback)
	},

	db: {
		songs: {
			list: () => ipcRenderer.invoke('db:songs:list'),
			get: (id) => ipcRenderer.invoke('db:songs:get', id),
			create: (data) => ipcRenderer.invoke('db:songs:create', data),
			update: (id, data) => ipcRenderer.invoke('db:songs:update', id, data),
			delete: (id) => ipcRenderer.invoke('db:songs:delete', id)
		},
		services: {
			list: () => ipcRenderer.invoke('db:services:list'),
			get: (id) => ipcRenderer.invoke('db:services:get', id),
			create: (data) => ipcRenderer.invoke('db:services:create', data),
			update: (id, data) => ipcRenderer.invoke('db:services:update', id, data),
			duplicate: (id) => ipcRenderer.invoke('db:services:duplicate', id),
			delete: (id) => ipcRenderer.invoke('db:services:delete', id)
		},
		serviceItems: {
			separateSlides: (id) => ipcRenderer.invoke('db:serviceItems:separateSlides', id),
			list: (serviceId) => ipcRenderer.invoke('db:serviceItems:list', serviceId),
			add: (serviceId, item) => ipcRenderer.invoke('db:serviceItems:add', serviceId, item),
			update: (id, data) => ipcRenderer.invoke('db:serviceItems:update', id, data),
			reorder: (serviceId, itemIds) =>
				ipcRenderer.invoke('db:serviceItems:reorder', serviceId, itemIds),
			delete: (id) => ipcRenderer.invoke('db:serviceItems:delete', id)
		},
		media: {
			list: () => ipcRenderer.invoke('db:media:list'),
			add: (filePath) => ipcRenderer.invoke('db:media:add', filePath),
			relink: (id, filePath) => ipcRenderer.invoke('db:media:relink', id, filePath),
			delete: (id) => ipcRenderer.invoke('db:media:delete', id),
			verify: (id) => ipcRenderer.invoke('db:media:verify', id),
			setSubtitle: (id, data) => ipcRenderer.invoke('db:media:setSubtitle', id, data),
			setVideoFit: (id, fit) => ipcRenderer.invoke('db:media:setVideoFit', id, fit),
			pickSubtitleFile: (options) => ipcRenderer.invoke('db:media:pickSubtitleFile', options)
		},
		bibles: {
			list: () => ipcRenderer.invoke('db:bibles:list'),
			importXml: (filePath) => ipcRenderer.invoke('db:bibles:importXml', filePath),
			installBundled: () => ipcRenderer.invoke('db:bibles:installBundled'),
			stats: (bibleId) => ipcRenderer.invoke('db:bibles:stats', bibleId),
			delete: (bibleId) => ipcRenderer.invoke('db:bibles:delete', bibleId),
			searchReference: (bibleId, reference) =>
				ipcRenderer.invoke('db:bibles:searchReference', bibleId, reference)
		},
		slideGroups: {
			list: () => ipcRenderer.invoke('db:slideGroups:list'),
			get: (id) => ipcRenderer.invoke('db:slideGroups:get', id),
			create: (data) => ipcRenderer.invoke('db:slideGroups:create', data),
			update: (id, data) => ipcRenderer.invoke('db:slideGroups:update', id, data),
			verifyBackground: (filePath) =>
				ipcRenderer.invoke('db:slideGroups:verifyBackground', filePath),
			relinkBackground: (slideId, filePath) =>
				ipcRenderer.invoke('db:slideGroups:relinkBackground', slideId, filePath),
			delete: (id) => ipcRenderer.invoke('db:slideGroups:delete', id)
		},
		themes: {
			list: () => ipcRenderer.invoke('db:themes:list'),
			get: (id) => ipcRenderer.invoke('db:themes:get', id),
			create: (data) => ipcRenderer.invoke('db:themes:create', data),
			update: (id, data) => ipcRenderer.invoke('db:themes:update', id, data),
			delete: (id) => ipcRenderer.invoke('db:themes:delete', id)
		}
	},

	media: {
		pickFile: (options) => ipcRenderer.invoke('media:pickFile', options)
	},

	crash: {
		consumeMarker: () => ipcRenderer.invoke('ops:consumeCrashMarker')
	},

	stage: {
		open: () => ipcRenderer.invoke('stage:open'),
		close: () => ipcRenderer.invoke('stage:close'),
		isOpen: () => ipcRenderer.invoke('stage:isOpen'),
		onStateChange: (callback) => {
			const handler = (_event: unknown, open: boolean) => callback(open);
			ipcRenderer.on('stage:stateChange', handler);
			void ipcRenderer.invoke('stage:onStateChange').catch(() => {});
			return () => {
				ipcRenderer.removeListener('stage:stateChange', handler);
			};
		},
		publish: (payload) => ipcRenderer.invoke('stage:publish', payload)
	},

	updates: {
		check: () => ipcRenderer.invoke('updates:check'),
		openDownload: (url) => ipcRenderer.invoke('updates:openDownload', url),
		openProjectLink: (target) => ipcRenderer.invoke('updates:openProjectLink', target)
	},

	ops: {
		preflight: (serviceId) => ipcRenderer.invoke('ops:preflight', serviceId),
		diagnostics: () => ipcRenderer.invoke('ops:diagnostics'),
		copyDiagnostics: () => ipcRenderer.invoke('ops:copyDiagnostics'),
		backupDatabase: () => ipcRenderer.invoke('ops:backupDatabase'),
		backupLibrary: () => ipcRenderer.invoke('ops:backupLibrary'),
		restoreDatabase: () => ipcRenderer.invoke('ops:restoreDatabase'),
		exportService: (serviceId) => ipcRenderer.invoke('ops:exportService', serviceId),
		importService: () => ipcRenderer.invoke('ops:importService'),
		importSongsText: () => ipcRenderer.invoke('ops:importSongsText'),
		exportDesignAssets: () => ipcRenderer.invoke('ops:exportDesignAssets'),
		importDesignAssets: () => ipcRenderer.invoke('ops:importDesignAssets'),
		createDemoService: () => ipcRenderer.invoke('ops:createDemoService')
	}
};

contextBridge.exposeInMainWorld('electronAPI', api);
