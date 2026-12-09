declare global {
	interface Window {
		electronAPI: import('./lib/electron').ElectronAPI;
	}
}

export {};
