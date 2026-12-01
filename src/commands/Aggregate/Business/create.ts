import { ChatInputCommandInteraction } from 'discord.js';
import { DEFAULT_GRAPH_THEME, GRAPH_THEME_OPTIONS, isGraphTheme } from '../../../core/roleGraph.js';

export function buildBusinessModal(customId: string, title: string, current?: { name: string; codeName: string; backgroundTheme: string }): object {
    const theme = current && isGraphTheme(current.backgroundTheme) ? current.backgroundTheme : DEFAULT_GRAPH_THEME;
    return {
        title,
        custom_id:  customId,
        components: [
            {
                type:      18,
                label:     'Display Name',
                component: { type: 4, custom_id: 'name', style: 1, max_length: 200, required: true, placeholder: 'Business Display Name', value: current?.name },
            },
            {
                type:        18,
                label:       'Code Name',
                description: 'Lowercase letters, numbers, and underscores only — must be unique in this server',
                component:   { type: 4, custom_id: 'code_name', style: 1, max_length: 200, required: true, placeholder: 'business_code_name', value: current?.codeName },
            },
            {
                type:        18,
                label:       'Background Theme',
                description: 'Decor behind the rank chart',
                component:   {
                    type:      21,
                    custom_id: 'background_theme',
                    required:  true,
                    options:   GRAPH_THEME_OPTIONS.map(o => ({ ...o, default: o.value === theme })),
                },
            },
        ],
    };
}

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    await interaction.showModal(buildBusinessModal('business_create_modal', 'Create Business') as never);
}
