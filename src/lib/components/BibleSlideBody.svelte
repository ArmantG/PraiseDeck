<script lang="ts">
	let { body }: { body: string } = $props();

	const lines = $derived(
		body.split(/\r?\n/).map((line, index) => {
			const verseMatch = line.match(/^(\d{1,3})\s+(.+)$/);
			return {
				key: `${index}:${line}`,
				number: verseMatch?.[1],
				text: verseMatch?.[2] ?? line
			};
		})
	);
</script>

<span class="scripture-body">
	{#each lines as line (line.key)}
		<span class="scripture-line">
			{#if line.number}
				<sup class="verse-number">{line.number}</sup>
			{/if}{line.text}
		</span>
	{/each}
</span>

<style>
	.scripture-body {
		display: block;
		white-space: normal;
	}

	.scripture-line {
		display: block;
		text-wrap: balance;
	}

	.scripture-line + .scripture-line {
		margin-top: 0.18em;
	}

	.verse-number {
		margin-inline-end: 0.22em;
		color: color-mix(in srgb, currentColor 62%, #7b0a63 38%);
		font-family: 'Inter Variable', Inter, 'Segoe UI', system-ui, sans-serif;
		font-size: 0.48em;
		font-weight: 760;
		letter-spacing: 0;
		line-height: 0;
		text-shadow: none;
		vertical-align: super;
	}

	@supports not (color: color-mix(in srgb, black, white)) {
		.verse-number {
			color: currentColor;
			opacity: 0.62;
		}
	}
</style>
