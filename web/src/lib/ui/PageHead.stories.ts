import type { Meta, StoryObj } from '@storybook/sveltekit';
import { createRawSnippet } from 'svelte';
import PageHead from './PageHead.svelte';

const links = createRawSnippet(() => ({
	render: () => '<a href="#history">History and statistics</a>'
}));

const meta = {
	title: 'Layout/PageHead',
	component: PageHead,
	tags: ['autodocs'],
	parameters: {
		docs: {
			description: {
				component:
					'A primary page’s heading with its secondary links beside it. With large text the links move under the heading; each link is a 44px touch target.'
			}
		}
	},
	args: { title: 'Logbook', linksLabel: 'Your totals', children: links }
} satisfies Meta<typeof PageHead>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
