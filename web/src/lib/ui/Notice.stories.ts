import type { Meta, StoryObj } from '@storybook/sveltekit';
import { createRawSnippet } from 'svelte';
import Notice from './Notice.svelte';

const text = (html: string) => createRawSnippet(() => ({ render: () => html }));

const meta = {
	title: 'Feedback/Notice',
	component: Notice,
	tags: ['autodocs'],
	parameters: {
		docs: {
			description: {
				component:
					'A titled message block. The tone sets the colours only; the title is always a heading, so the message does not depend on colour.'
			}
		}
	},
	args: {
		title: 'Heads up',
		children: text('<p>Something worth knowing before you continue.</p>')
	}
} satisfies Meta<typeof Notice>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Info: Story = {};
export const Ok: Story = { args: { tone: 'ok', title: 'Saved' } };
export const Warn: Story = { args: { tone: 'warn', title: 'Check this' } };
export const Bad: Story = { args: { tone: 'bad', title: 'Could not save' } };
