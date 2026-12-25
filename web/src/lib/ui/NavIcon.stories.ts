import type { Meta, StoryObj } from '@storybook/sveltekit';
import NavIcon from './NavIcon.svelte';

const meta = {
	title: 'Navigation/Nav icon',
	component: NavIcon,
	tags: ['autodocs'],
	parameters: {
		docs: {
			description: {
				component:
					'The decorative icon of a tab in the bottom bar. It is hidden from assistive technology; the tab’s text names it.'
			}
		}
	}
} satisfies Meta<typeof NavIcon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Explore: Story = { args: { name: 'explore' } };
export const Logbook: Story = { args: { name: 'logbook' } };
export const Friends: Story = { args: { name: 'friends' } };
export const Me: Story = { args: { name: 'me' } };
