import type { Meta, StoryObj } from '@storybook/sveltekit';
import { createRawSnippet } from 'svelte';
import MetaLine from './Meta.svelte';

const text = (html: string) => createRawSnippet(() => ({ render: () => html }));

const meta = {
	title: 'Layout/Meta',
	component: MetaLine,
	tags: ['autodocs'],
	parameters: {
		docs: {
			description: {
				component:
					'A secondary line under a title (a type, a date, a place) in the muted text colour. Never the only place a fact appears: it is for detail, not for status.'
			}
		}
	},
	args: { children: text('Reserve · PD Optimum 176 · Owned') }
} satisfies Meta<typeof MetaLine>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Small: Story = { args: { small: true } };
