import type { Meta, StoryObj } from '@storybook/sveltekit';
import SearchRow from './SearchRow.svelte';

const meta = {
	title: 'Forms/SearchRow',
	component: SearchRow,
	tags: ['autodocs'],
	parameters: {
		docs: {
			description: {
				component:
					'A search box with its visible name and its button, for a GET form: the text lives in the URL, so it works without JavaScript.'
			}
		}
	},
	args: {
		id: 'q',
		label: 'Place, aircraft or notes',
		placeholder: 'Search places, aircraft and notes',
		maxlength: 100
	}
} satisfies Meta<typeof SearchRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};
export const Filled: Story = { args: { defaultValue: 'Skydive Algarve' } };
