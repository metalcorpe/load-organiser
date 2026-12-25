import type { Meta, StoryObj } from '@storybook/sveltekit';
import TextArea from './TextArea.svelte';

const meta = {
	title: 'Forms/Text area',
	component: TextArea,
	tags: ['autodocs'],
	parameters: {
		docs: {
			description: {
				component:
					'A textarea whose saved text is rendered by the server, so an early submit never posts an empty field. After load the field owns its text.'
			}
		}
	},
	args: { name: 'notes', 'aria-label': 'Notes', rows: 4 }
} satisfies Meta<typeof TextArea>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};
export const WithSavedText: Story = { args: { initial: 'Clean exit, stable canopy ride.' } };
