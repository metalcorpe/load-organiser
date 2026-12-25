import type { Meta, StoryObj } from '@storybook/sveltekit';
import ThemeToggle from './ThemeToggle.svelte';

const meta = {
	title: 'Navigation/Theme toggle',
	component: ThemeToggle,
	tags: ['autodocs'],
	parameters: {
		docs: {
			description: {
				component:
					'The one theme control. Each press posts to the next choice (device setting, light, dark); the icon shows the current one.'
			}
		}
	}
} satisfies Meta<typeof ThemeToggle>;

export default meta;
type Story = StoryObj<typeof meta>;

export const System: Story = { args: { theme: 'system' } };
export const Light: Story = { args: { theme: 'light' } };
export const Dark: Story = { args: { theme: 'dark' } };
