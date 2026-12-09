<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { tryElectron } from '#lib/electron.ts';
	import { serviceStore } from '#lib/stores/service.svelte.ts';
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import SlideAlignmentControl from '#lib/components/SlideAlignmentControl.svelte';
	import SlideTextSizeControl from '#lib/components/SlideTextSizeControl.svelte';
	import ToastRelay from '#lib/components/ToastRelay.svelte';
	import type { Theme } from '#lib/types.ts';
	import { FONT_OPTIONS } from '#lib/utils/projection-fonts.ts';

	type LyricThemeDraft = Pick<
		Theme,
		'background_color' | 'text_color' | 'font_family' | 'font_size' | 'text_align' | 'padding'
	>;

	interface Props {
		panel: Snippet<[Theme, Snippet]>;
	}

	let { panel }: Props = $props();

	const FONT_SIZE_OPTIONS = [
		{ label: 'Small', value: '2.5rem' },
		{ label: 'Medium', value: '3rem' },
		{ label: 'Large', value: '3.5rem' },
		{ label: 'Extra large', value: '4rem' },
		{ label: 'Maximum', value: '4.5rem' }
	] as const;
	const PADDING_OPTIONS = [
		{ label: 'Tight full screen', value: '42px 56px' },
		{ label: 'Wide full screen', value: '56px 72px' },
		{ label: 'Centered', value: '72px 88px' },
		{ label: 'Safe margins', value: '96px 120px' },
		{ label: 'Upper third', value: '18vh 88px 36vh' },
		{ label: 'Lower third', value: '38vh 88px 72px' }
	] as const;
	const TEXT_COLOR_PRESETS = [
		{ label: 'Warm white', value: '#faf7f2' },
		{ label: 'Soft blue white', value: '#eef6ff' },
		{ label: 'Amber', value: '#f8d68a' }
	] as const;
	const BACKGROUND_PRESETS = [
		{ label: 'Warm dark', value: '#151217' },
		{ label: 'Midnight', value: '#08111f' },
		{ label: 'Deep plum', value: '#2f1027' }
	] as const;

	let themes = $state<Theme[]>([]);
	let selectedThemeId = $state('');
	let draft = $state<LyricThemeDraft>(draftFromTheme(null));
	let message = $state('');
	let error = $state('');
	let isSaving = $state(false);

	const lyricThemes = $derived(sortedLyricThemes(themes));
	const selectedTheme = $derived(
		lyricThemes.find((theme) => theme.id === selectedThemeId) ?? lyricThemes[0] ?? null
	);
	const previewTheme = $derived(buildThemePreview(selectedTheme, draft));
	const selectedPaddingKnown = $derived(
		PADDING_OPTIONS.some((option) => option.value === draft.padding)
	);

	onMount(async () => {
		await loadThemes();
	});

	function sortedLyricThemes(source: Theme[]): Theme[] {
		return source
			.filter((theme) => theme.type === 'lyrics')
			.sort((a, b) => {
				if (a.is_default !== b.is_default) return b.is_default - a.is_default;
				return a.name.localeCompare(b.name);
			});
	}

	function draftFromTheme(theme: Theme | null): LyricThemeDraft {
		return {
			background_color: theme?.background_color ?? '#151217',
			text_color: theme?.text_color ?? '#faf7f2',
			font_family: theme?.font_family ?? 'Inter, Segoe UI, system-ui, sans-serif',
			font_size: theme?.font_size ?? '3rem',
			text_align: theme?.text_align ?? 'center',
			padding: theme?.padding ?? '42px 56px'
		};
	}

	function buildThemePreview(theme: Theme | null, values: LyricThemeDraft): Theme {
		return {
			id: theme?.id ?? 'lyrics-preview-theme',
			name: theme?.name ?? 'Lyrics style',
			type: 'lyrics',
			background_color: values.background_color,
			background_image_path: theme?.background_image_path ?? null,
			text_color: values.text_color,
			font_family: values.font_family,
			font_size: values.font_size,
			text_align: values.text_align,
			padding: values.padding,
			is_default: theme?.is_default ?? 0,
			created_at: theme?.created_at ?? 0
		};
	}

	async function loadThemes(preferredThemeId = selectedThemeId) {
		const api = tryElectron();
		if (!api) {
			error = 'Lyric style controls are available in the desktop app.';
			return;
		}
		try {
			const loadedThemes = await api.db.themes.list();
			const loadedLyricThemes = sortedLyricThemes(loadedThemes);
			const defaultLyrics =
				loadedLyricThemes.find((theme) => theme.is_default === 1) ?? loadedLyricThemes[0] ?? null;
			const nextTheme =
				loadedLyricThemes.find((theme) => theme.id === preferredThemeId) ?? defaultLyrics ?? null;
			themes = loadedThemes;
			selectedThemeId = nextTheme?.id ?? '';
			draft = draftFromTheme(nextTheme);
			error = '';
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not load lyric styles.';
		}
	}

	function chooseTheme(themeId: string) {
		selectedThemeId = themeId;
		const theme = lyricThemes.find((entry) => entry.id === themeId) ?? null;
		draft = draftFromTheme(theme);
		message = '';
		error = '';
	}

	async function saveLyricStyle() {
		const api = tryElectron();
		message = '';
		error = '';
		if (!api) {
			error = 'Run the desktop app to save lyric styles.';
			return;
		}
		isSaving = true;
		try {
			const payload = {
				type: 'lyrics' as const,
				background_color: draft.background_color,
				text_color: draft.text_color,
				font_family: draft.font_family,
				font_size: draft.font_size,
				text_align: draft.text_align,
				padding: draft.padding
			};
			const saved = selectedThemeId
				? await api.db.themes.update(selectedThemeId, payload)
				: await api.db.themes.create({ name: 'Default Lyrics', is_default: 1, ...payload });
			await loadThemes(saved.id);
			await serviceStore.refreshThemes();
			await serviceStore.refreshCurrentService();
			message = `Saved ${saved.name}. Existing lyric slides will use this style.`;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not save lyric style.';
		} finally {
			isSaving = false;
		}
	}
</script>

{#snippet controls()}
	<div class="ds-card bg-bg/60 p-3.5">
		<ToastRelay {error} {message} />

		<div class="mb-3 flex items-start justify-between gap-3">
			<div class="min-w-0">
				<h4 class="flex items-center gap-1.5 text-label font-semibold text-ink-muted uppercase">
					<Icon name="sliders" size={13} />
					Lyric style
				</h4>
				<p class="mt-1 text-label text-ink-muted">
					Controls song lyric slides in preview and live output.
				</p>
			</div>
			<Button variant="primary" size="sm" onclick={saveLyricStyle} disabled={isSaving}>
				<Icon name="check" size={14} />
				{isSaving ? 'Saving…' : 'Save style'}
			</Button>
		</div>

		<div class="grid gap-3">
			{#if lyricThemes.length > 0}
				<label class="ds-field min-w-0">
					<span>Preset</span>
					<select
						class="min-w-0"
						value={selectedThemeId}
						onchange={(event) => chooseTheme(event.currentTarget.value)}
					>
						{#each lyricThemes as theme (theme.id)}
							<option value={theme.id}>
								{theme.name}{theme.is_default === 1 ? ' (default)' : ''}
							</option>
						{/each}
					</select>
				</label>
			{/if}

			<SlideTextSizeControl
				value={draft.font_size}
				presets={FONT_SIZE_OPTIONS}
				onchange={(size) => (draft.font_size = size)}
			/>

			<label class="ds-field min-w-0">
				<span>Text position</span>
				<select
					class="min-w-0"
					value={draft.padding ?? '42px 56px'}
					onchange={(event) => (draft = { ...draft, padding: event.currentTarget.value })}
				>
					{#if !selectedPaddingKnown && draft.padding}
						<option value={draft.padding}>Custom ({draft.padding})</option>
					{/if}
					{#each PADDING_OPTIONS as padding (padding.value)}
						<option value={padding.value}>{padding.label}</option>
					{/each}
				</select>
			</label>

			<label class="ds-field min-w-0">
				<span>Font</span>
				<select
					class="min-w-0"
					value={draft.font_family ?? FONT_OPTIONS[0].value}
					onchange={(event) => (draft = { ...draft, font_family: event.currentTarget.value })}
				>
					{#each FONT_OPTIONS as font (font.value)}
						<option value={font.value}>{font.label}</option>
					{/each}
				</select>
			</label>

			<SlideAlignmentControl
				value={draft.text_align}
				onchange={(alignment) => (draft.text_align = alignment)}
			/>

			<label class="ds-field min-w-0">
				<span>Text color</span>
				<input
					type="color"
					value={draft.text_color ?? '#faf7f2'}
					oninput={(event) => (draft = { ...draft, text_color: event.currentTarget.value })}
				/>
			</label>
			<div class="flex flex-wrap gap-1.5">
				{#each TEXT_COLOR_PRESETS as color (color.value)}
					<button
						type="button"
						class="flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-label transition-colors {draft.text_color ===
						color.value
							? 'border-primary bg-primary-soft font-medium text-ink'
							: 'hover:border-border-strong border-border bg-surface text-ink-muted hover:text-ink'}"
						onclick={() => (draft = { ...draft, text_color: color.value })}
					>
						<span
							class="h-3.5 w-3.5 rounded-sm border border-border"
							style="background: {color.value};"
						></span>
						{color.label}
					</button>
				{/each}
			</div>

			<label class="ds-field min-w-0">
				<span>Background</span>
				<input
					type="color"
					value={draft.background_color ?? '#151217'}
					oninput={(event) => (draft = { ...draft, background_color: event.currentTarget.value })}
				/>
			</label>
			<div class="flex flex-wrap gap-1.5">
				{#each BACKGROUND_PRESETS as color (color.value)}
					<button
						type="button"
						class="flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-label transition-colors {draft.background_color ===
						color.value
							? 'border-primary bg-primary-soft font-medium text-ink'
							: 'hover:border-border-strong border-border bg-surface text-ink-muted hover:text-ink'}"
						onclick={() => (draft = { ...draft, background_color: color.value })}
					>
						<span
							class="h-3.5 w-3.5 rounded-sm border border-border"
							style="background: {color.value};"
						></span>
						{color.label}
					</button>
				{/each}
			</div>
		</div>
	</div>
{/snippet}

{@render panel(previewTheme, controls)}
