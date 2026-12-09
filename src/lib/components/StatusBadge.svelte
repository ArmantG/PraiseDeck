<script lang="ts">
	import type { OutputMode } from '#lib/types.ts';

	interface Props {
		mode: OutputMode;
		label?: string;
	}

	let { mode, label }: Props = $props();

	const labels: Record<OutputMode, string> = {
		live: 'LIVE',
		hidden: 'HIDDEN',
		blank: 'BLANK',
		logo: 'LOGO',
		freeze: 'FROZEN',
		'test-pattern': 'TEST'
	};

	const classes: Record<OutputMode, string> = {
		live: '',
		hidden: 'is-hidden',
		blank: 'is-blank',
		logo: '',
		freeze: 'is-ready',
		'test-pattern': 'is-test'
	};
</script>

<span class="ds-output-status {classes[mode]} min-w-0">
	<b class="shrink-0">
		{#if mode === 'live'}
			<span class="ds-live-dot is-pulsing bg-current!" aria-hidden="true"></span>
		{/if}
		{labels[mode]}
	</b>
	{#if mode === 'live' && label}
		<span class="max-w-44 truncate" title={label}>{label}</span>
	{/if}
</span>
