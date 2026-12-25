import type { Meta, StoryObj } from '@storybook/sveltekit';
import FormError from './FormError.svelte';

const meta = {
	title: 'Feedback/FormError',
	component: FormError,
	tags: ['autodocs'],
	parameters: {
		docs: {
			description: {
				component:
					"A form's error message, announced as an alert. Without a message it renders nothing, so it can sit in every form."
			}
		}
	},
	args: {
		id: 'example-error',
		message: 'Enter the code from the email.'
	}
} satisfies Meta<typeof FormError>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithMessage: Story = {};
export const Empty: Story = { args: { message: undefined } };
