import { ButtonInteraction, MessageFlags } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { renderRoleView } from './role.js';

export async function handleViewRolesUpdate(interaction: ButtonInteraction): Promise<void> {
    const factionId = interaction.customId.slice('faction_viewroles_update:'.length);

    await interaction.deferUpdate();

    const view = await renderRoleView(factionId, interaction.guildId!);
    if (!view) {
        await interaction.followUp({
            flags:      MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'This faction no longer exists.' }] }],
        } as never);
        return;
    }

    await interaction.editReply({
        flags:      MessageFlags.IsComponentsV2,
        files:      view.files,
        components: view.components,
    } as never);
}
