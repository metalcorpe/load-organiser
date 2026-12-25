import type { Meta, StoryObj } from '@storybook/sveltekit';
import { createRawSnippet } from 'svelte';
import Actions from './Actions.svelte';

const buttons = createRawSnippet(() => ({
	render: () =>
		'<a class="btn preset-filled-primary-500" href="#add">Add a component</a><a href="#archived">Show archived gear</a>'
}));

const meta = {
	title: 'Layout/Actions',
	component: Actions,
	tags: ['autodocs'],
	parameters: {
		docs: {
			description: {
				component:
					'The main action and the links beside it, in one wrapping row. The main action comes first so it is the first thing reached by keyboard.'
			}
		}
	},
	args: { children: buttons }
} satisfies Meta<typeof Actions>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Tight: Story = { args: { gap: 'sm' } };
