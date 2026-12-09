<script lang="ts">
	import { getAbortSignal, onMount } from 'svelte';
	import BrandMark from '#lib/components/BrandMark.svelte';
	import OutputStage from '#lib/components/OutputStage.svelte';
	import SlideOutputContent from '#lib/components/SlideOutputContent.svelte';
	import { tryElectron } from '#lib/electron.ts';
	import { toMediaUrl } from '#lib/utils/media-url.ts';
	import type { Attachment } from 'svelte/attachments';
	import type { OutputState, Slide } from '#lib/types.ts';

	const LETTERBOX_SAMPLE_WIDTH = 160;
	const LETTERBOX_MIN_BLACK_RATIO = 0.94;
	const LETTERBOX_BLACK_THRESHOLD = 12;
	const LETTERBOX_MIN_BAR_RATIO = 0.04;
	const LETTERBOX_MAX_AUTO_SCALE = 1.35;
	const LETTERBOX_CHECK_INTERVAL_MS = 500;
	type NormalizedVideoFit = 'contain' | 'cover' | 'stretch';
	type SubtitleCue = { start: number; end: number; text: string };
	type VideoIdentity = { url: string; fit: NormalizedVideoFit };

	let outputState = $state<OutputState>({
		mode: 'hidden',
		currentSlide: null,
		frozenSlide: null,
		liveWindowOpen: true,
		targetDisplayId: null,
		targetDisplayLabel: null,
		actualDisplayId: null,
		actualDisplayLabel: null,
		displayDisconnected: false,
		isFullscreen: false,
		mediaPlayback: null
	});

	let videoEl = $state<HTMLVideoElement | null>(null);
	let audioEl = $state<HTMLAudioElement | null>(null);
	let currentVideoTime = $state(0);
	let letterboxSample = $state.raw<{
		video: VideoIdentity;
		scale: number;
		checkedAt: number;
	} | null>(null);
	let subtitleFailure = $state.raw<{ generation: number; message: string } | null>(null);

	let subtitleGeneration = 0;

	const registerVideo: Attachment<HTMLVideoElement> = (node) => {
		videoEl = node;
		return () => {
			if (videoEl === node) videoEl = null;
		};
	};

	const registerAudio: Attachment<HTMLAudioElement> = (node) => {
		audioEl = node;
		return () => {
			if (audioEl === node) audioEl = null;
		};
	};

	onMount(() => {
		const api = tryElectron();
		if (!api) return;

		let active = true;
		let receivedPush = false;
		const unsubState = api.output.onStateChange((state) => {
			receivedPush = true;
			outputState = state;
		});
		void api.output
			.getState()
			.then((state) => {
				if (active && !receivedPush) outputState = state;
			})
			.catch((error) => console.error('Could not read the live output state.', error));

		// Subscribe to media control commands
		const unsubMedia = api.output.onMediaControl((action, value) => {
			const media = videoEl ?? audioEl;
			if (!media) return;
			if (action === 'play') {
				void media.play().catch(() => {
					reportMediaStatus(media, 'Media playback could not start.');
				});
			} else if (action === 'pause') media.pause();
			else if (action === 'stop') {
				media.pause();
				media.currentTime = 0;
				reportMediaStatus(media);
			} else if (action === 'seek' && value !== undefined) {
				media.currentTime = value;
				reportMediaStatus(media);
			}
		});

		return () => {
			active = false;
			unsubState();
			unsubMedia();
		};
	});

	const slide = $derived<Slide | null>(
		outputState.mode === 'freeze'
			? (outputState.frozenSlide ?? outputState.currentSlide)
			: outputState.currentSlide
	);
	const isBlank = $derived(outputState.mode === 'blank' || outputState.mode === 'hidden');
	const isLogo = $derived(outputState.mode === 'logo');
	const isTest = $derived(outputState.mode === 'test-pattern');
	const isLive = $derived(
		(outputState.mode === 'live' || outputState.mode === 'freeze') && slide !== null
	);

	const mediaUrl = $derived(slide?.filePath ? toMediaUrl(slide.filePath) : '');
	const subtitleUrl = $derived(slide?.subtitlePath ? toMediaUrl(slide.subtitlePath) : '');
	const subtitleOffset = $derived(slide?.subtitleOffsetMs ?? 0);
	const subtitlePosition = $derived(slide?.subtitlePosition ?? 'bottom');
	const videoFit = $derived(normalizeVideoFit(slide?.videoFit));
	const videoIdentity = $derived({ url: mediaUrl, fit: videoFit });
	const videoObjectFit = $derived(
		videoFit === 'cover' ? 'cover' : videoFit === 'stretch' ? 'fill' : 'contain'
	);
	const videoTransformScale = $derived(
		letterboxSample?.video === videoIdentity ? letterboxSample.scale : 1
	);
	const videoElementStyle = $derived(
		`width: 100%; height: 100%; object-fit: ${videoObjectFit}; display: block; background: #000; transform: scale(${videoTransformScale}); transform-origin: center center;`
	);
	const videoUsesFullViewport = $derived(slide?.type === 'video' && Boolean(slide.filePath));

	const activeSubtitleUrl = $derived(isLive && slide?.type === 'video' ? subtitleUrl : '');
	const subtitleRequest = $derived.by(() => {
		const url = activeSubtitleUrl;
		const generation = ++subtitleGeneration;
		const cues = url ? fetchSubtitleCues(url, generation, getAbortSignal()) : Promise.resolve([]);
		return { generation, cues };
	});
	const subtitleCuePromise = $derived(subtitleRequest.cues);
	const lastSubtitleError = $derived(
		subtitleFailure?.generation === subtitleRequest.generation ? subtitleFailure.message : null
	);

	function normalizeVideoFit(value: Slide['videoFit'] | string | undefined): NormalizedVideoFit {
		if (value === 'cover' || value === 'fill-screen' || value === 'fullscreen') return 'cover';
		if (value === 'stretch' || value === 'fill') return 'stretch';
		return 'contain';
	}

	function parseSubtitleTimestamp(value: string): number | null {
		const match = value.trim().match(/^(?:(\d+):)?(\d{2}):(\d{2})[.,](\d{3})/);
		if (!match) return null;
		const hours = Number(match[1] ?? 0);
		const minutes = Number(match[2]);
		const seconds = Number(match[3]);
		const milliseconds = Number(match[4]);
		if (![hours, minutes, seconds, milliseconds].every(Number.isFinite)) return null;
		return hours * 3600 + minutes * 60 + seconds + milliseconds / 1000;
	}

	function parseWebVttCues(source: string): SubtitleCue[] {
		return source
			.replace(/^\uFEFF/, '')
			.split(/\r?\n\r?\n+/)
			.flatMap((block) => {
				const lines = block
					.split(/\r?\n/)
					.map((line) => line.trim())
					.filter(Boolean);
				if (lines.length === 0 || lines[0] === 'WEBVTT' || lines[0].startsWith('NOTE')) return [];

				const timingIndex = lines.findIndex((line) => line.includes('-->'));
				if (timingIndex < 0) return [];
				const [startRaw, endRaw] = lines[timingIndex].split('-->').map((part) => part.trim());
				const start = parseSubtitleTimestamp(startRaw);
				const end = parseSubtitleTimestamp(endRaw.split(/\s+/)[0] ?? '');
				const text = lines
					.slice(timingIndex + 1)
					.join('\n')
					.replace(/<[^>]+>/g, '')
					.trim();
				if (start === null || end === null || end <= start || !text) return [];
				return [{ start, end, text }];
			});
	}

	async function fetchSubtitleCues(
		url: string,
		generation: number,
		signal: AbortSignal
	): Promise<SubtitleCue[]> {
		const isCurrent = () =>
			!signal.aborted && generation === subtitleGeneration && url === activeSubtitleUrl;
		try {
			const response = await fetch(url, { signal });
			if (!isCurrent()) return [];
			if (!response.ok) {
				reportSubtitleError(`Subtitle file could not be loaded (${response.status}).`, generation);
				return [];
			}
			const cues = parseWebVttCues(await response.text());
			if (!isCurrent()) return [];
			if (cues.length === 0) {
				reportSubtitleError('Subtitle file loaded, but no readable cues were found.', generation);
			}
			return cues;
		} catch {
			if (isCurrent())
				reportSubtitleError(
					'Subtitle file could not be loaded from the local media protocol.',
					generation
				);
			return [];
		}
	}

	function subtitleTextFor(cues: SubtitleCue[], currentTime: number, offsetMs: number): string {
		const offsetSeconds = offsetMs / 1000;
		return (
			cues.find((cue) => {
				const start = Math.max(0, cue.start + offsetSeconds);
				const end = Math.max(start + 0.001, cue.end + offsetSeconds);
				return currentTime >= start && currentTime <= end;
			})?.text ?? ''
		);
	}

	function reportSubtitleError(message: string, generation: number) {
		subtitleFailure = { generation, message };
		console.warn(message);
		if (videoEl) {
			reportMediaStatus(videoEl, message);
		}
	}

	function rowBlackRatio(data: Uint8ClampedArray, width: number, row: number): number {
		let blackPixels = 0;
		for (let x = 0; x < width; x += 1) {
			const offset = (row * width + x) * 4;
			const brightness = Math.max(data[offset], data[offset + 1], data[offset + 2]);
			if (brightness <= LETTERBOX_BLACK_THRESHOLD) blackPixels += 1;
		}
		return blackPixels / width;
	}

	function detectLetterboxCropScale(video: HTMLVideoElement): number {
		if (video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) return 1;

		try {
			const sampleHeight = Math.max(
				45,
				Math.round((LETTERBOX_SAMPLE_WIDTH * video.videoHeight) / video.videoWidth)
			);
			const canvas = document.createElement('canvas');
			canvas.width = LETTERBOX_SAMPLE_WIDTH;
			canvas.height = sampleHeight;
			const context = canvas.getContext('2d', { willReadFrequently: true });
			if (!context) return 1;
			context.drawImage(video, 0, 0, LETTERBOX_SAMPLE_WIDTH, sampleHeight);
			const { data } = context.getImageData(0, 0, LETTERBOX_SAMPLE_WIDTH, sampleHeight);

			let top = 0;
			while (
				top < sampleHeight / 2 &&
				rowBlackRatio(data, LETTERBOX_SAMPLE_WIDTH, top) >= LETTERBOX_MIN_BLACK_RATIO
			) {
				top += 1;
			}

			let bottom = sampleHeight - 1;
			while (
				bottom > sampleHeight / 2 &&
				rowBlackRatio(data, LETTERBOX_SAMPLE_WIDTH, bottom) >= LETTERBOX_MIN_BLACK_RATIO
			) {
				bottom -= 1;
			}

			const barPixels = top + (sampleHeight - 1 - bottom);
			if (barPixels < sampleHeight * LETTERBOX_MIN_BAR_RATIO) return 1;
			const activeHeight = bottom - top + 1;
			if (activeHeight <= 0) return 1;
			const scale = (sampleHeight / activeHeight) * 1.015;
			return Math.min(LETTERBOX_MAX_AUTO_SCALE, Math.max(1, scale));
		} catch {
			return 1;
		}
	}

	function maybeUpdateLetterboxCrop(media: HTMLMediaElement) {
		if (!(media instanceof HTMLVideoElement) || videoFit !== 'cover') return;
		const previous = letterboxSample?.video === videoIdentity ? letterboxSample : null;
		const now = performance.now();
		if (previous && now - previous.checkedAt < LETTERBOX_CHECK_INTERVAL_MS) return;

		const currentScale = previous?.scale ?? 1;
		const detectedScale = detectLetterboxCropScale(media);
		letterboxSample = {
			video: videoIdentity,
			scale: detectedScale > currentScale + 0.01 ? detectedScale : currentScale,
			checkedAt: now
		};
	}

	function mediaErrorMessage(media: HTMLMediaElement): string | null {
		const code = media.error?.code;
		if (!code) return null;
		if (code === MediaError.MEDIA_ERR_ABORTED) return 'Media playback was interrupted.';
		if (code === MediaError.MEDIA_ERR_NETWORK) return 'Media could not be loaded from disk.';
		if (code === MediaError.MEDIA_ERR_DECODE) return 'Media format could not be decoded.';
		if (code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED) return 'Media format is not supported.';
		return 'Media playback failed.';
	}

	function reportMediaStatus(media: HTMLMediaElement, error: string | null = null) {
		const api = tryElectron();
		if (!api) return;
		void api.output.mediaStatus({
			playing: !media.paused && !media.ended,
			currentTime: Number.isFinite(media.currentTime) ? media.currentTime : 0,
			duration: Number.isFinite(media.duration) ? media.duration : 0,
			error
		});
	}

	function handleMediaEvent(media: HTMLMediaElement) {
		if (media instanceof HTMLVideoElement) {
			currentVideoTime = media.currentTime;
			maybeUpdateLetterboxCrop(media);
		}
		reportMediaStatus(media, media instanceof HTMLVideoElement ? lastSubtitleError : null);
	}

	function handleMediaError(media: HTMLMediaElement) {
		reportMediaStatus(media, mediaErrorMessage(media));
	}
</script>

<svelte:head>
	<title>Live Output</title>
	<style>
		body {
			cursor: none;
			margin: 0;
			padding: 0;
			overflow: hidden;
			background: #000;
		}
	</style>
</svelte:head>

<div
	class="live-output"
	data-live-output-route="true"
	style="width: 100vw; height: 100vh; background: #000; overflow: hidden; position: relative;"
>
	{#if isLive && slide?.type === 'video' && slide.filePath && videoUsesFullViewport}
		{#key `${mediaUrl}:${subtitleUrl}:${subtitleOffset}:${subtitlePosition}:${videoFit}`}
			<div class="video-output video-fullscreen">
				<!-- svelte-ignore a11y_media_has_caption -->
				<video
					{@attach registerVideo}
					src={mediaUrl}
					autoplay
					crossorigin="anonymous"
					style={videoElementStyle}
					onplay={(event) => handleMediaEvent(event.currentTarget)}
					onpause={(event) => handleMediaEvent(event.currentTarget)}
					ontimeupdate={(event) => handleMediaEvent(event.currentTarget)}
					onseeked={(event) => handleMediaEvent(event.currentTarget)}
					onloadeddata={(event) => handleMediaEvent(event.currentTarget)}
					onloadedmetadata={(event) => handleMediaEvent(event.currentTarget)}
					onended={(event) => handleMediaEvent(event.currentTarget)}
					onerror={(event) => handleMediaError(event.currentTarget as HTMLMediaElement)}
				></video>
				{#await subtitleCuePromise then cues}
					{@const subtitleText = subtitleTextFor(cues, currentVideoTime, subtitleOffset)}
					{#if subtitleText}
						<div class={`subtitle-overlay subtitle-${subtitlePosition}`}>
							{#each subtitleText.split('\n') as line, index (`${index}:${line}`)}
								<div>{line}</div>
							{/each}
						</div>
					{/if}
				{/await}
			</div>
		{/key}
	{:else}
		<div class="live-stage">
			{#if isTest}
				<!-- Test pattern -->
				<div
					class="test-pattern"
					style="width: 100%; height: 100%; display: grid; grid-template-rows: 1fr 1fr 1fr 1fr;"
				>
					<div style="background: #ff0000;"></div>
					<div style="background: #00ff00;"></div>
					<div style="background: #0000ff;"></div>
					<div style="background: #ffffff; display: grid; place-items: center;">
						<span
							style="color: #000; font-size: 2rem; font-weight: 700; font-family: Inter, sans-serif;"
						>
							TEST OUTPUT{#if outputState.targetDisplayLabel}
								— {outputState.targetDisplayLabel}{/if}
						</span>
					</div>
				</div>
			{:else if isLogo}
				<div class="logo-output">
					<BrandMark size="xl" label="PraiseDeck" />
					<div class="logo-wordmark">PraiseDeck</div>
				</div>
			{:else if isBlank}
				<div aria-hidden="true" style="width: 100%; height: 100%; background: #000;"></div>
			{:else if isLive && slide}
				{#if slide.type === 'text'}
					<OutputStage>
						<SlideOutputContent {slide} />
					</OutputStage>
				{:else if slide.type === 'bible'}
					<OutputStage>
						<SlideOutputContent {slide} />
					</OutputStage>
				{:else if slide.type === 'image' && slide.filePath}
					<OutputStage>
						<SlideOutputContent {slide} />
					</OutputStage>
				{:else if slide.type === 'video' && slide.filePath}
					{#key `${mediaUrl}:${subtitleUrl}:${subtitleOffset}:${subtitlePosition}:${videoFit}`}
						<div class="video-output">
							<!-- svelte-ignore a11y_media_has_caption -->
							<video
								{@attach registerVideo}
								src={mediaUrl}
								autoplay
								crossorigin="anonymous"
								style={videoElementStyle}
								onplay={(event) => handleMediaEvent(event.currentTarget)}
								onpause={(event) => handleMediaEvent(event.currentTarget)}
								ontimeupdate={(event) => handleMediaEvent(event.currentTarget)}
								onseeked={(event) => handleMediaEvent(event.currentTarget)}
								onloadeddata={(event) => handleMediaEvent(event.currentTarget)}
								onloadedmetadata={(event) => handleMediaEvent(event.currentTarget)}
								onended={(event) => handleMediaEvent(event.currentTarget)}
								onerror={(event) => handleMediaError(event.currentTarget as HTMLMediaElement)}
							></video>
							{#await subtitleCuePromise then cues}
								{@const subtitleText = subtitleTextFor(cues, currentVideoTime, subtitleOffset)}
								{#if subtitleText}
									<div class={`subtitle-overlay subtitle-${subtitlePosition}`}>
										{#each subtitleText.split('\n') as line, index (`${index}:${line}`)}
											<div>{line}</div>
										{/each}
									</div>
								{/if}
							{/await}
						</div>
					{/key}
				{:else if slide.type === 'audio' && slide.filePath}
					<div
						style="width: 100%; height: 100%; display: grid; place-items: center; background: #151217;"
					>
						<div style="color: #faf7f2; font-family: Inter, sans-serif; text-align: center;">
							<div style="font-size: 2rem; margin-bottom: 12px;">♪</div>
							<div style="font-size: 1.25rem;">{slide.title ?? 'Audio playback'}</div>
						</div>
						<audio
							{@attach registerAudio}
							src={mediaUrl}
							autoplay
							onplay={(event) => handleMediaEvent(event.currentTarget)}
							onpause={(event) => handleMediaEvent(event.currentTarget)}
							ontimeupdate={(event) => handleMediaEvent(event.currentTarget)}
							onloadedmetadata={(event) => handleMediaEvent(event.currentTarget)}
							onended={(event) => handleMediaEvent(event.currentTarget)}
							onerror={(event) => handleMediaError(event.currentTarget as HTMLMediaElement)}
						></audio>
					</div>
				{:else}
					<!-- No content to display -->
				{/if}
			{:else}
				<!-- Default: hidden/black -->
			{/if}
		</div>
	{/if}
</div>

<style>
	.live-output {
		font-family: 'Inter Variable', 'Inter', 'Segoe UI', system-ui, sans-serif;
	}
	.live-stage {
		position: absolute;
		inset: 0;
		width: 100vw;
		height: 100vh;
		overflow: hidden;
		background: #000;
		container-type: size;
	}
	.test-pattern {
		animation: none;
	}
	.logo-output {
		width: 100%;
		height: 100%;
		display: grid;
		place-items: center;
		align-content: center;
		gap: clamp(20px, 4cqh, 48px);
		background: #121015;
	}
	.logo-output :global(.pd-brand-mark) {
		width: clamp(132px, 15cqw, 240px);
		height: auto;
	}
	.logo-wordmark {
		color: #f8f5f1;
		font-size: clamp(2.4rem, 6cqw, 6.5rem);
		font-weight: 800;
		line-height: 1;
		letter-spacing: 0;
	}
	.video-output {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
		line-height: 0;
		background: #000;
	}
	.video-output :global(video) {
		display: block;
		width: 100%;
		height: 100%;
	}
	.video-output.video-fullscreen {
		position: fixed;
		inset: 0;
		box-sizing: border-box;
		width: 100vw;
		height: 100vh;
		margin: 0;
		padding: 0;
		container-type: size;
	}
	.subtitle-overlay {
		position: absolute;
		left: 72px;
		right: 72px;
		z-index: 2;
		pointer-events: none;
		color: white;
		font-size: clamp(40px, 5.4cqw, 72px);
		font-weight: 750;
		line-height: 1.12;
		text-align: center;
		text-wrap: balance;
		text-shadow:
			0 3px 6px rgb(0 0 0 / 0.95),
			0 0 18px rgb(0 0 0 / 0.8);
	}
	.subtitle-overlay > div {
		display: inline;
		padding: 0.02em 0.22em 0.08em;
		background: rgb(0 0 0 / 0.42);
		box-decoration-break: clone;
		-webkit-box-decoration-break: clone;
	}
	.subtitle-overlay > div + div {
		display: block;
		margin-top: 0.08em;
	}
	.subtitle-overlay.subtitle-top {
		top: 56px;
	}
	.subtitle-overlay.subtitle-middle {
		top: 50%;
		transform: translateY(-50%);
	}
	.subtitle-overlay.subtitle-bottom {
		bottom: 56px;
	}
</style>
