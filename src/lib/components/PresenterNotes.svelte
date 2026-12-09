<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { renderPresenterNotes } from '#lib/utils/presenter-notes.ts';
	import {
		formatPresentationTime,
		presentationTimeRemaining,
		type PresentationTimerState
	} from '#lib/utils/presentation-timer.ts';

	let {
		serviceId,
		visible = true,
		markdown = '',
		targetMinutes = 30,
		onsave
	}: {
		serviceId: string;
		visible?: boolean;
		markdown?: string;
		targetMinutes?: number;
		onsave: (markdown: string, minutes: number) => Promise<void>;
	} = $props();

	let draft = $state(untrack(() => markdown));
	let savedMarkdown = $state(untrack(() => markdown));
	let minutes = $state(untrack(() => targetMinutes));
	let savedMinutes = $state(untrack(() => targetMinutes));
	let editing = $state(untrack(() => !markdown.trim()));
	let saving = $state(false);
	let error = $state('');
	let notice = $state('');
	let showOutline = $state(false);
	let showTimerSettings = $state(false);
	let amberMinutes = $state(5);
	let redMinutes = $state(1);
	let amberInput = $state<number | undefined>(5);
	let redInput = $state<number | undefined>(1);
	let alertsError = $state('');
	let alertsNotice = $state('');
	let fontSize = $state(25);
	let now = $state(Date.now());
	let timer = $state<PresentationTimerState>({
		durationMs: untrack(() => targetMinutes * 60_000),
		elapsedMs: 0,
		startedAt: null
	});
	let readingPane: HTMLElement | undefined;
	let readingPosition = 0;
	const rendered = $derived(renderPresenterNotes(draft));
	const dirty = $derived(draft !== savedMarkdown || minutes !== savedMinutes);
	const remaining = $derived(presentationTimeRemaining(timer, now));
	const running = $derived(timer.startedAt !== null);
	const urgency = $derived(
		remaining <= redMinutes * 60_000
			? 'critical'
			: remaining <= amberMinutes * 60_000
				? 'warning'
				: 'normal'
	);
	const alertsKey = 'praisedeck:notes-timer-alerts';
	const draftKey = $derived(`praisedeck:notes-draft:${serviceId}`);
	const timerKey = $derived(`praisedeck:notes-timer:${serviceId}`);
	const positionKey = $derived(`praisedeck:notes-position:${serviceId}`);

	onMount(() => {
		try {
			const storedAlerts = JSON.parse(localStorage.getItem(alertsKey) ?? 'null');
			if (validAlertThresholds(storedAlerts?.amberMinutes, storedAlerts?.redMinutes)) {
				amberMinutes = amberInput = storedAlerts.amberMinutes;
				redMinutes = redInput = storedAlerts.redMinutes;
			}
		} catch {
			// Keep the default alerts if local preferences are unavailable or invalid.
		}
		try {
			const storedDraft = JSON.parse(localStorage.getItem(draftKey) ?? 'null');
			if (
				storedDraft &&
				storedDraft.base === savedMarkdown &&
				typeof storedDraft.markdown === 'string' &&
				storedDraft.markdown.length <= 200_000
			) {
				draft = storedDraft.markdown;
				editing = true;
				notice = 'Restored your unsaved draft';
			}
			const storedTimer = JSON.parse(localStorage.getItem(timerKey) ?? 'null');
			if (
				storedTimer &&
				Number.isFinite(storedTimer.durationMs) &&
				storedTimer.durationMs >= 60_000 &&
				storedTimer.durationMs <= 240 * 60_000 &&
				Number.isFinite(storedTimer.elapsedMs) &&
				storedTimer.elapsedMs >= 0 &&
				(storedTimer.startedAt === null ||
					(Number.isFinite(storedTimer.startedAt) && storedTimer.startedAt > 0))
			) {
				timer = storedTimer;
				minutes = storedTimer.durationMs / 60_000;
			}
			const position = Number(localStorage.getItem(positionKey));
			const preferredSize = Number(localStorage.getItem('praisedeck:notes-font-size'));
			if (Number.isInteger(preferredSize) && preferredSize >= 18 && preferredSize <= 36)
				fontSize = preferredSize;
			if (Number.isFinite(position) && position >= 0) readingPosition = position;
			readingPane?.scrollTo(0, readingPosition);
		} catch {
			// Invalid local session data never prevents reading saved service notes.
		}
		const interval = window.setInterval(() => {
			if (timer.startedAt !== null) now = Date.now();
		}, 250);
		return () => {
			window.clearInterval(interval);
			rememberPosition();
		};
	});

	function validAlertThresholds(amber: unknown, red: unknown) {
		return (
			typeof amber === 'number' &&
			typeof red === 'number' &&
			Number.isInteger(amber) &&
			Number.isInteger(red) &&
			red >= 1 &&
			amber <= 240 &&
			amber > red
		);
	}

	function saveTimerSettings(event: SubmitEvent) {
		event.preventDefault();
		alertsNotice = '';
		const amber = Number(amberInput);
		const red = Number(redInput);
		if (!validAlertThresholds(amber, red)) {
			alertsError =
				'Choose whole minutes from 1 to 240. Amber must be earlier than red (more minutes left).';
			return;
		}
		try {
			localStorage.setItem(alertsKey, JSON.stringify({ amberMinutes: amber, redMinutes: red }));
			amberMinutes = amber;
			redMinutes = red;
			alertsError = '';
			alertsNotice = 'Timer settings saved';
		} catch {
			alertsError = 'Could not save timer settings. Please try again.';
		}
	}

	function attachReadingPane(element: HTMLElement) {
		readingPane = element;
		if (visible && !editing) {
			element.scrollTo(0, readingPosition);
			element.focus({ preventScroll: true });
		}
		return () => {
			readingPane = undefined;
		};
	}

	function rememberPosition() {
		if (readingPane && visible && !editing) readingPosition = readingPane.scrollTop;
		try {
			localStorage.setItem(positionKey, String(readingPosition));
		} catch {
			/* Reading works without local storage. */
		}
	}

	function rememberDraft() {
		notice = '';
		try {
			localStorage.setItem(draftKey, JSON.stringify({ base: savedMarkdown, markdown: draft }));
		} catch {
			/* Saving to the service remains available. */
		}
	}

	function rememberTimer() {
		try {
			localStorage.setItem(timerKey, JSON.stringify(timer));
		} catch {
			/* The current timer still works. */
		}
	}

	function setDuration(value: number) {
		if (running) return;
		if (!Number.isInteger(value) || value < 1 || value > 240) {
			error = 'Choose a whole number of minutes between 1 and 240.';
			return;
		}
		error = '';
		minutes = value;
		timer = { durationMs: minutes * 60_000, elapsedMs: 0, startedAt: null };
		rememberTimer();
	}

	function changeFontSize(value: number) {
		fontSize = Math.min(36, Math.max(18, value));
		try {
			localStorage.setItem('praisedeck:notes-font-size', String(fontSize));
		} catch {
			/* Reading size still changes for this session. */
		}
	}

	function toggleTimer() {
		now = Date.now();
		timer = running
			? {
					...timer,
					elapsedMs: timer.elapsedMs + Math.max(0, now - timer.startedAt!),
					startedAt: null
				}
			: { ...timer, startedAt: now };
		rememberTimer();
	}

	function resetTimer() {
		now = Date.now();
		timer = { durationMs: minutes * 60_000, elapsedMs: 0, startedAt: null };
		rememberTimer();
	}

	async function saveNotes() {
		if (saving || !dirty) return;
		saving = true;
		error = '';
		notice = '';
		try {
			await onsave(draft, minutes);
			savedMarkdown = draft;
			savedMinutes = minutes;
			editing = false;
			notice = 'Notes saved';
			try {
				localStorage.removeItem(draftKey);
			} catch {
				/* Saved in the service database. */
			}
		} catch (err) {
			error =
				err instanceof Error ? err.message : 'Could not save notes. Your draft is still here.';
		} finally {
			saving = false;
		}
	}

	function toggleEditing() {
		rememberPosition();
		editing = !editing;
		showOutline = false;
	}

	function jumpToHeading(id: string) {
		const heading = readingPane?.querySelector<HTMLElement>(`#${id}`);
		if (heading && readingPane) {
			readingPane.scrollTop +=
				heading.getBoundingClientRect().top - readingPane.getBoundingClientRect().top - 28;
			readingPane.focus({ preventScroll: true });
		}
		showOutline = false;
		rememberPosition();
	}
</script>

<section class="presenter-notes" data-presenter-notes aria-label="Presenter notes">
	<header class="notes-toolbar">
		<div class="notes-heading">
			<h3>Presenter notes</h3>
			<span>Private · this screen only</span>
		</div>
		<div class="notes-countdown {urgency}">
			<span role="timer" aria-label="Presentation time remaining">
				{formatPresentationTime(remaining)}
			</span>
			<small>
				{remaining < 0
					? 'Over time'
					: running
						? urgency === 'critical'
							? 'Red alert'
							: urgency === 'warning'
								? 'Amber alert'
								: 'Remaining'
						: timer.elapsedMs > 0
							? 'Paused'
							: 'Ready'}
			</small>
		</div>
		<div class="notes-actions">
			<button class="notes-control" onclick={toggleEditing} disabled={saving}>
				{editing ? 'Read notes' : 'Edit notes'}
			</button>
			<button class="notes-control notes-save" onclick={saveNotes} disabled={!dirty || saving}>
				{saving ? 'Saving…' : 'Save notes'}
			</button>
		</div>
	</header>
	<div class="notes-tools">
		<button
			class="notes-control"
			aria-label="Notes outline"
			aria-expanded={showOutline}
			disabled={editing || rendered.headings.length === 0}
			onclick={() => (showOutline = !showOutline)}
		>
			Outline
		</button>
		<div class="notes-size" role="group" aria-label="Notes text size">
			<button
				class="notes-control"
				aria-label="Smaller notes text"
				disabled={fontSize <= 18}
				onclick={() => changeFontSize(fontSize - 1)}
			>
				A−
			</button>
			<button
				class="notes-control"
				aria-label="Larger notes text"
				disabled={fontSize >= 36}
				onclick={() => changeFontSize(fontSize + 1)}
			>
				A+
			</button>
		</div>
		<div class="notes-timer-controls">
			<div class="notes-duration">
				<label class="sr-only" for="notes-duration">Presentation duration (minutes)</label><input
					id="notes-duration"
					type="number"
					min="1"
					max="240"
					step="1"
					value={minutes}
					disabled={running || saving}
					onchange={(event) => {
						setDuration(Number(event.currentTarget.value));
						event.currentTarget.value = String(minutes);
					}}
				/><span>min</span>
			</div>
			<button
				class="notes-control"
				aria-label={running ? 'Pause timer' : 'Start timer'}
				onclick={toggleTimer}
			>
				{running ? 'Pause' : timer.elapsedMs > 0 ? 'Resume' : 'Start'}
			</button>
			<button class="notes-control" aria-label="Reset timer" onclick={resetTimer}>Reset</button>
			<button
				class="notes-control"
				aria-expanded={showTimerSettings}
				aria-controls="notes-timer-settings"
				onclick={() => (showTimerSettings = !showTimerSettings)}
			>
				Timer settings
			</button>
		</div>
	</div>
	<form
		id="notes-timer-settings"
		class="notes-timer-settings"
		hidden={!showTimerSettings}
		novalidate
		onsubmit={saveTimerSettings}
	>
		<fieldset>
			<legend>Timer alerts</legend>
			<p id="notes-alerts-help">
				Change the countdown color at these times. Applies to all services on this device.
			</p>
			<div class="notes-alert-fields">
				<label class="notes-alert-amber" for="notes-amber-minutes">
					Amber at (minutes left)
					<input
						id="notes-amber-minutes"
						type="number"
						min="2"
						max="240"
						step="1"
						bind:value={amberInput}
						aria-describedby="notes-alerts-help"
					/>
				</label>
				<label class="notes-alert-red" for="notes-red-minutes">
					Red at (minutes left)
					<input
						id="notes-red-minutes"
						type="number"
						min="1"
						max="239"
						step="1"
						bind:value={redInput}
						aria-describedby="notes-alerts-help"
					/>
				</label>
				<button class="notes-control notes-save" type="submit">Save timer settings</button>
			</div>
		</fieldset>
		{#if alertsError}<p class="notes-alert-error" role="alert">{alertsError}</p>{/if}
		<p class="notes-alert-notice" role="status">{alertsNotice}</p>
	</form>
	{#if error}<p class="notes-error" role="alert">{error}</p>{/if}
	<div class="notes-status" role="status">
		{dirty ? 'Unsaved changes' : notice || 'Saved with this service'}
	</div>
	{#if showOutline}
		<nav class="notes-outline" aria-label="Notes sections">
			<div>
				<strong>Sections</strong><button
					class="notes-control"
					onclick={() => (showOutline = false)}
				>
					Close outline
				</button>
			</div>
			{#each rendered.headings as heading (heading.id)}
				<button
					class={['notes-outline-link', { subheading: heading.level > 2 }]}
					aria-label={`Jump to ${heading.text}`}
					onclick={() => jumpToHeading(heading.id)}
				>
					{heading.text}
				</button>
			{/each}
		</nav>
	{/if}
	<div class="notes-editor" hidden={!editing}>
		<label for="presenter-markdown">Markdown presenter notes</label>
		<textarea
			id="presenter-markdown"
			value={draft}
			maxlength="200000"
			disabled={saving}
			oninput={(event) => {
				draft = event.currentTarget.value;
				rememberDraft();
			}}
			placeholder="# Sermon title&#10;&#10;## Opening&#10;&#10;Paste your Markdown here. **Emphasise key words**, use *quiet prompts*, and add ## headings for the outline."
		></textarea>
		<p>Use # headings, **bold**, *italics*, &gt; quotes, and lists. Notes are never projected.</p>
	</div>
	<!-- svelte-ignore a11y_no_noninteractive_tabindex (The scrollable reading region must be keyboard reachable.) -->
	<div
		class="notes-reading"
		hidden={editing}
		role="region"
		aria-label="Presenter notes reading view"
		tabindex="0"
		{@attach attachReadingPane}
		onscroll={rememberPosition}
		style={`--notes-font-size: ${fontSize}px;`}
	>
		{#if draft.trim()}
			<!-- Rendered Markdown is sanitized with a strict HTML allowlist before insertion. -->
			<!-- eslint-disable-next-line svelte/no-at-html-tags -->
			<div class="notes-copy">{@html rendered.html}</div>
		{:else}
			<div class="notes-empty">
				<h4>Your notes belong here.</h4>
				<p>
					Choose Edit notes to paste your sermon or speaking notes. Headings become a section
					outline.
				</p>
			</div>
		{/if}
	</div>
</section>

<style>
	.presenter-notes {
		--notes-bg: oklch(0.16 0.012 290);
		--notes-surface: oklch(0.205 0.014 290);
		--notes-text: oklch(0.9 0.014 80);
		--notes-muted: oklch(0.7 0.02 80);
		--notes-border: oklch(0.34 0.018 290);
		--notes-gold: oklch(0.84 0.11 85);
		--notes-blue: oklch(0.81 0.065 240);
		--notes-hover: oklch(0.27 0.025 290);
		position: relative;
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
		overflow: hidden;
		background: var(--notes-bg);
		color: var(--notes-text);
		color-scheme: dark;
	}
	:global([data-operator-theme='sunset']) .presenter-notes {
		--notes-bg: var(--color-bg);
		--notes-surface: var(--color-surface-raised);
		--notes-text: var(--color-ink);
		--notes-muted: var(--color-ink-muted);
		--notes-border: var(--color-control-border);
		--notes-gold: var(--color-focus);
		--notes-hover: var(--color-primary-soft);
	}
	.notes-toolbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 12px;
		padding: 16px 24px 12px;
	}
	.notes-heading h3 {
		font-size: 15px;
		font-weight: 650;
	}
	.notes-heading > span {
		font-size: 11px;
		color: var(--notes-muted);
	}
	.notes-countdown {
		min-width: 112px;
		padding: 4px 12px;
		border: 1px solid var(--notes-border);
		border-radius: 8px;
		background: var(--notes-surface);
		text-align: center;
		font-variant-numeric: tabular-nums;
	}
	.notes-countdown > span {
		display: block;
		font-size: 25px;
		font-weight: 650;
		letter-spacing: 0.02em;
		line-height: 1.15;
	}
	.notes-countdown small {
		color: var(--notes-muted);
		font-size: 10px;
		letter-spacing: 0.09em;
		text-transform: uppercase;
	}
	.notes-countdown.warning {
		border-color: color-mix(in oklch, var(--notes-gold) 45%, var(--notes-border));
	}
	.notes-countdown.warning > span {
		color: var(--notes-gold);
	}
	.notes-countdown.critical {
		border-color: oklch(0.78 0.14 25 / 0.55);
	}
	.notes-countdown.critical > span,
	.notes-countdown.critical small {
		color: oklch(0.78 0.14 25);
	}
	.notes-actions,
	.notes-tools,
	.notes-size,
	.notes-timer-controls {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.notes-tools {
		flex-wrap: wrap;
		padding: 0 24px 10px;
		border-bottom: 1px solid var(--notes-border);
	}
	.notes-timer-controls {
		margin-left: auto;
	}
	.notes-control {
		min-height: 32px;
		border: 1px solid var(--notes-border);
		border-radius: 6px;
		padding: 5px 10px;
		background: var(--notes-surface);
		color: var(--notes-text);
		font-size: 12px;
		font-weight: 550;
		cursor: pointer;
	}
	.notes-control:hover:not(:disabled),
	.notes-outline-link:hover {
		border-color: var(--notes-gold);
		background: var(--notes-hover);
	}
	.notes-control:focus-visible,
	.notes-outline-link:focus-visible,
	input:focus-visible,
	textarea:focus-visible,
	.notes-reading:focus-visible {
		outline: 2px solid var(--notes-gold);
		outline-offset: 2px;
	}
	.notes-control:disabled {
		cursor: default;
		opacity: 0.45;
	}
	.notes-save:not(:disabled) {
		color: var(--notes-gold);
		border-color: oklch(0.55 0.065 85);
	}
	.notes-duration {
		display: flex;
		align-items: center;
		gap: 4px;
		color: var(--notes-muted);
		font-size: 11px;
	}
	.notes-duration input,
	.notes-alert-fields input {
		width: 56px;
		border: 1px solid var(--notes-border);
		border-radius: 6px;
		padding: 5px 6px;
		background: var(--notes-surface);
		color: var(--notes-text);
		font-size: 13px;
	}
	.notes-timer-settings {
		padding: 12px 24px 4px;
		border-bottom: 1px solid var(--notes-border);
		background: var(--notes-surface);
		font-size: 12px;
	}
	.notes-timer-settings legend {
		font-weight: 650;
	}
	.notes-timer-settings fieldset > p {
		margin: 4px 0 12px;
		color: var(--notes-muted);
	}
	.notes-alert-fields {
		display: flex;
		align-items: end;
		flex-wrap: wrap;
		gap: 12px 20px;
	}
	.notes-alert-fields label {
		display: grid;
		gap: 6px;
	}
	.notes-alert-amber {
		color: var(--notes-gold);
	}
	.notes-alert-red,
	.notes-alert-error {
		color: oklch(0.8 0.13 25);
	}
	.notes-alert-error {
		margin-top: 10px;
	}
	.notes-alert-notice {
		min-height: 24px;
		padding-top: 6px;
		color: var(--notes-muted);
	}
	.notes-status {
		min-height: 25px;
		padding: 5px 24px;
		color: var(--notes-muted);
		font-size: 10px;
	}
	.notes-error {
		padding: 10px 24px;
		color: oklch(0.8 0.13 25);
		font-size: 13px;
	}
	.notes-reading {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		scroll-padding-block: 28px;
	}
	.notes-copy {
		max-width: 70ch;
		margin: 0 auto;
		padding: 28px 40px max(140px, 50vh);
		font-family: 'EB Garamond Variable', Georgia, serif;
		font-size: var(--notes-font-size);
		line-height: 1.8;
		overflow-wrap: anywhere;
	}
	.notes-copy :global(h1),
	.notes-copy :global(h2),
	.notes-copy :global(h3),
	.notes-copy :global(h4),
	.notes-copy :global(h5),
	.notes-copy :global(h6) {
		color: var(--notes-text);
		font-weight: 600;
		line-height: 1.3;
		margin: 1.8em 0 0.55em;
		scroll-margin-block-start: 28px;
	}
	.notes-copy :global(h1) {
		font-size: 1.7em;
	}
	.notes-copy > :global(:first-child) {
		margin-block-start: 0;
	}
	.notes-copy :global(h2) {
		font-size: 1.35em;
		padding-bottom: 0.3em;
		border-bottom: 1px solid var(--notes-border);
	}
	.notes-copy :global(h3) {
		font-size: 1.15em;
	}
	.notes-copy :global(p) {
		margin: 0 0 1.15em;
	}
	.notes-copy :global(strong) {
		color: var(--notes-gold);
		font-weight: 700;
	}
	.notes-copy :global(em) {
		color: var(--notes-blue);
		font-style: italic;
	}
	.notes-copy :global(blockquote) {
		margin: 1.4em 0;
		padding: 0.85em 1.1em;
		border: 1px solid var(--notes-border);
		border-radius: 6px;
		background: var(--notes-surface);
		color: var(--notes-blue);
		font-style: italic;
	}
	.notes-copy :global(blockquote p:last-child) {
		margin-bottom: 0;
	}
	.notes-copy :global(ul),
	.notes-copy :global(ol) {
		padding-left: 1.5em;
		margin: 0 0 1.2em;
	}
	.notes-copy :global(ul) {
		list-style: disc;
	}
	.notes-copy :global(ol) {
		list-style: decimal;
	}
	.notes-copy :global(li) {
		margin-bottom: 0.35em;
	}
	.notes-copy :global(hr) {
		margin: 2em 0;
		border: 0;
		border-top: 1px solid var(--notes-border);
	}
	.notes-copy :global(pre) {
		overflow-x: auto;
		padding: 1em;
		border-radius: 6px;
		background: var(--notes-surface);
		font-size: 0.7em;
	}
	.notes-copy :global(code) {
		color: var(--notes-blue);
		font-family: ui-monospace, monospace;
		font-size: 0.8em;
	}
	.notes-copy :global(table) {
		width: 100%;
		font-size: 0.85em;
		border-collapse: collapse;
		margin-bottom: 1.2em;
	}
	.notes-copy :global(th),
	.notes-copy :global(td) {
		padding: 0.4em 0.6em;
		border: 1px solid var(--notes-border);
		text-align: left;
	}
	.notes-outline {
		position: absolute;
		z-index: 5;
		top: 120px;
		left: 20px;
		right: 20px;
		max-height: 60%;
		overflow-y: auto;
		padding: 12px;
		border: 1px solid var(--notes-border);
		border-radius: 8px;
		background: var(--notes-surface);
		box-shadow: 0 12px 35px oklch(0.1 0.01 290 / 0.4);
	}
	.notes-outline > div {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 12px;
		margin-bottom: 8px;
		font-size: 13px;
	}
	.notes-outline-link {
		display: block;
		width: 100%;
		min-height: 38px;
		padding: 8px 10px;
		border-radius: 4px;
		text-align: left;
		font-size: 14px;
		cursor: pointer;
	}
	.notes-outline-link.subheading {
		padding-left: 24px;
		color: var(--notes-muted);
	}
	.notes-editor {
		flex: 1;
		min-height: 0;
		padding: 12px 24px 20px;
	}
	.notes-editor:not([hidden]) {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.notes-editor > label {
		font-size: 12px;
		color: var(--notes-muted);
	}
	.notes-editor textarea {
		flex: 1;
		min-height: 140px;
		resize: none;
		padding: 16px;
		border: 1px solid var(--notes-border);
		border-radius: 6px;
		background: var(--notes-surface);
		color: var(--notes-text);
		font:
			14px/1.7 ui-monospace,
			monospace;
	}
	.notes-editor > p {
		font-size: 11px;
		color: var(--notes-muted);
	}
	.notes-empty {
		max-width: 48ch;
		padding: 40px;
		color: var(--notes-muted);
		line-height: 1.7;
	}
	.notes-empty h4 {
		color: var(--notes-text);
		font-size: 24px;
		font-family: Georgia, serif;
		margin-bottom: 12px;
	}
	@media (max-width: 1100px) {
		.notes-toolbar {
			padding: 12px 16px;
		}
		.notes-tools {
			padding-inline: 16px;
		}
		.notes-copy {
			padding-inline: 24px;
		}
		.notes-editor {
			padding-inline: 16px;
		}
	}
	@media (max-height: 720px) {
		.notes-toolbar {
			gap: 8px;
			padding-block: 8px;
		}
		.notes-tools {
			padding-block-end: 6px;
		}
		.notes-reading {
			scroll-padding-block: 12px;
		}
		.notes-copy {
			padding-block-start: 12px;
		}
		.notes-empty,
		.notes-editor {
			padding-block: 8px 12px;
		}
		.notes-editor textarea {
			min-height: 0;
		}
	}
</style>
