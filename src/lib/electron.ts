import type {
	DisplayInfo,
	Bible,
	BibleStats,
	DiagnosticsReport,
	BibleImportResult,
	BibleSearchResult,
	MediaItem,
	OutputMode,
	OutputState,
	OperationResult,
	PreflightReport,
	Service,
	ServiceInput,
	ServiceItem,
	SlideGroup,
	StagePayload,
	SlideGroupSlideInput,
	Song,
	SongInput,
	Theme,
	SubtitlePosition,
	UpdateInfo,
	VideoFit
} from './types';

export interface LiveElectronAPI {
	system: {
		isElectron: boolean;
		platform: NodeJS.Platform | 'browser';
	};
	output: Pick<
		ElectronAPI['output'],
		'getState' | 'onStateChange' | 'onMediaControl' | 'mediaStatus'
	>;
	stage: {
		getLast: () => Promise<StagePayload | null>;
		onUpdate: (callback: (payload: StagePayload | null) => void) => () => void;
	};
}

// ════════════════════════════════════════════════════════════════════
// Electron IPC API type — matches the preload contextBridge exposure
// ════════════════════════════════════════════════════════════════════

export interface ElectronAPI {
	system: {
		isElectron: boolean;
		platform: NodeJS.Platform | 'browser';
	};

	displays: {
		getAll: () => Promise<DisplayInfo[]>;
		select: (id: number) => Promise<void>;
		moveOutput: (id: number) => Promise<void>;
		setFullscreen: (enabled: boolean) => Promise<void>;
		testPattern: (enabled: boolean) => Promise<void>;
	};

	output: {
		getState: () => Promise<OutputState>;
		onStateChange: (callback: (state: OutputState) => void) => () => void;
		onMediaControl: (callback: (action: string, value?: number) => void) => () => void;
		goLive: (slide: import('./types').Slide) => Promise<void>;
		setMode: (mode: OutputMode) => Promise<void>;
		clearLive: () => Promise<void>;
		openWindow: () => Promise<void>;
		focusWindow: () => Promise<void>;
		closeWindow: () => Promise<void>;
		mediaControl: (action: 'play' | 'pause' | 'stop' | 'seek', value?: number) => Promise<void>;
		mediaStatus: (playback: OutputState['mediaPlayback']) => Promise<void>;
	};

	db: {
		songs: {
			list: () => Promise<Song[]>;
			get: (id: string) => Promise<Song | null>;
			create: (data: SongInput) => Promise<Song>;
			update: (id: string, data: SongInput) => Promise<Song>;
			delete: (id: string) => Promise<void>;
		};
		services: {
			list: () => Promise<Service[]>;
			get: (id: string) => Promise<Service | null>;
			create: (data: ServiceInput) => Promise<Service>;
			update: (
				id: string,
				data: Partial<ServiceInput & { is_template: number; is_archived: number }>
			) => Promise<Service>;
			duplicate: (id: string) => Promise<Service>;
			delete: (id: string) => Promise<void>;
		};
		serviceItems: {
			separateSlides: (id: string) => Promise<string[]>;
			list: (serviceId: string) => Promise<ServiceItem[]>;
			add: (serviceId: string, item: Partial<ServiceItem>) => Promise<ServiceItem>;
			update: (id: string, data: Partial<ServiceItem>) => Promise<ServiceItem>;
			reorder: (serviceId: string, itemIds: string[]) => Promise<void>;
			delete: (id: string) => Promise<void>;
		};
		media: {
			list: () => Promise<MediaItem[]>;
			add: (filePath: string) => Promise<MediaItem>;
			relink: (id: string, filePath: string) => Promise<MediaItem>;
			delete: (id: string) => Promise<void>;
			verify: (id: string) => Promise<{ exists: boolean }>;
			setSubtitle: (
				id: string,
				data: {
					subtitlePath?: string | null;
					subtitleSourcePath?: string | null;
					subtitleOffsetMs?: number;
					subtitlePosition?: SubtitlePosition;
				}
			) => Promise<MediaItem>;
			setVideoFit: (id: string, fit: VideoFit) => Promise<MediaItem>;
			pickSubtitleFile: (options?: {
				filters?: { name: string; extensions: string[] }[];
			}) => Promise<string | null>;
		};
		bibles: {
			list: () => Promise<Bible[]>;
			importXml: (filePath: string) => Promise<BibleImportResult>;
			installBundled: () => Promise<BibleImportResult | null>;
			stats: (bibleId: string) => Promise<BibleStats>;
			delete: (bibleId: string) => Promise<void>;
			searchReference: (bibleId: string, reference: string) => Promise<BibleSearchResult>;
		};
		slideGroups: {
			list: () => Promise<SlideGroup[]>;
			get: (id: string) => Promise<SlideGroup | null>;
			create: (data: {
				name: string;
				slides: Partial<SlideGroupSlideInput>[];
			}) => Promise<SlideGroup>;
			update: (
				id: string,
				data: { name: string; slides: Partial<SlideGroupSlideInput>[] }
			) => Promise<SlideGroup>;
			verifyBackground: (filePath: string) => Promise<{ exists: boolean }>;
			relinkBackground: (slideId: string, filePath: string) => Promise<SlideGroup | null>;
			delete: (id: string) => Promise<void>;
		};
		themes: {
			list: () => Promise<Theme[]>;
			get: (id: string) => Promise<Theme | null>;
			create: (data: Partial<Theme>) => Promise<Theme>;
			update: (id: string, data: Partial<Theme>) => Promise<Theme>;
			delete: (id: string) => Promise<void>;
		};
	};

	media: {
		pickFile: (options?: {
			kind?: 'media' | 'bibleXml';
			filters?: { name: string; extensions: string[] }[];
		}) => Promise<string | null>;
	};

	crash: {
		/** True once after a crash was recorded on the previous run. */
		consumeMarker: () => Promise<boolean>;
	};

	stage: {
		open: () => Promise<void>;
		close: () => Promise<void>;
		isOpen: () => Promise<boolean>;
		onStateChange: (callback: (open: boolean) => void) => () => void;
		publish: (payload: StagePayload | null) => Promise<void>;
	};

	updates: {
		check: () => Promise<UpdateInfo | null>;
		openDownload: (url: string) => Promise<void>;
		openProjectLink: (target: 'sponsor' | 'paystack' | 'repository') => Promise<void>;
	};

	ops: {
		preflight: (serviceId?: string | null) => Promise<PreflightReport>;
		diagnostics: () => Promise<DiagnosticsReport>;
		copyDiagnostics: () => Promise<OperationResult>;
		backupDatabase: () => Promise<OperationResult>;
		backupLibrary: () => Promise<OperationResult>;
		restoreDatabase: () => Promise<OperationResult>;
		exportService: (serviceId: string) => Promise<OperationResult>;
		importService: () => Promise<OperationResult>;
		importSongsText: () => Promise<OperationResult>;
		exportDesignAssets: () => Promise<OperationResult>;
		importDesignAssets: () => Promise<OperationResult>;
		createDemoService: () => Promise<OperationResult>;
	};
}

// ════════════════════════════════════════════════════════════════════
// Safe accessor — works in browser (dev) and Electron
// ════════════════════════════════════════════════════════════════════

function getRawAPI(): unknown {
	if (typeof window !== 'undefined' && 'electronAPI' in window) {
		return (window as { electronAPI: unknown }).electronAPI;
	}
	return null;
}

export const isElectron = (): boolean => getRawAPI() !== null;

/**
 * Typed access to the Electron IPC API.
 * Throws a clear error if called outside Electron (e.g. in a plain browser).
 */
export function getElectron(): ElectronAPI {
	const api = getRawAPI();
	if (!api) {
		throw new Error(
			'Electron API not available. Run with "pnpm dev:electron" to use the desktop app.'
		);
	}
	return api as ElectronAPI;
}

/**
 * Optional access — returns the API or null if not in Electron.
 * Useful for components that gracefully degrade in browser mode.
 */
export function tryElectron(): ElectronAPI | null {
	const api = getRawAPI();
	return api ? (api as ElectronAPI) : null;
}
