import type { Meta, StoryObj } from '@storybook/sveltekit';
import { createRawSnippet } from 'svelte';
import FieldPair from './FieldPair.svelte';

const fields = createRawSnippet(() => ({
	render: () =>
		'<div class="field"><label for="a">Manufacturer</label><input id="a" /></div><div class="field"><label for="b">Model</label><input id="b" /></div>'
}));

const meta = {
	title: 'Forms/FieldPair',
	component: FieldPair,
	tags: ['autodocs'],
	parameters: {
		docs: {
			description: {
				component:
					'Two or three short fields on one row while each keeps its minimum width; one under the other on a narrow screen or with large text.'
			}
		}
	},
	args: { children: fields }
} satisfies Meta<typeof FieldPair>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Narrow: Story = { args: { min: '10rem' } };
