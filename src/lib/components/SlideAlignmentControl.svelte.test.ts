import { createAgent } from '@ui-sdk/svelte/agent';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import SlideAlignmentControl from './SlideAlignmentControl.svelte';

test('exposes the alignment choices by name and reports changes to the editor', async () => {
	const agent = createAgent();
	const onchange = vi.fn();
	const editor = await render(SlideAlignmentControl, { value: null, onchange });
	const group = editor.getByRole('radiogroup', { name: 'Text alignment' });
	await expect.element(group.getByRole('radio', { name: 'Center' })).toBeChecked();

	const control = agent.snapshot().find((entry) => entry.label === 'Text alignment');
	expect(control?.actions).toContain('setValue');
	const result = await agent.act({
		steps: [{ ref: 'Text alignment', action: 'setValue', args: ['right'] }]
	});
	expect(result.ok, result.error?.message).toBe(true);
	expect(onchange).toHaveBeenCalledWith('right');

	await editor.rerender({ value: 'right', onchange });
	await expect.element(group.getByRole('radio', { name: 'Right' })).toBeChecked();
});
