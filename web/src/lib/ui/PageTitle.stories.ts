import type { Meta, StoryObj } from '@storybook/sveltekit';
import { createRawSnippet } from 'svelte';
import PageTitle from './PageTitle.svelte';

const text = (html: string) => createRawSnippet(() => ({ render: () => html }));

const meta = {
	title: 'Layout/PageTitle',
	component: PageTitle,
	tags: ['autodocs'],
	parameters: {
		docs: {
			description: {
				component:
					'The name of a row or card. With an `href` it is the link that opens the row; without one it is plain text. It keeps the `title` class that the row lists use to make the whole row one tap target.'
			}
		}
	},
	args: { children: text('Main rig') }
} satisfies Meta<typeof PageTitle>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Plain: Story = {};
export const Link: Story = { args: { href: '/gear/1' } };
