import { ButtonInteraction, MessageFlags } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { buildViewMembersComponents, fetchFactionWithMembers } from './viewMembers.js';

export async function handleViewMembersUpdate(interaction: ButtonInteraction): Promise<void> {
    const factionId = interaction.customId.slice('faction_viewmembers_update:'.length);

    await interaction.deferUpdate();

    const faction = await fetchFactionWithMembers(factionId);
    if (!faction || faction.guildId !== interaction.guildId) {
        await interaction.followUp({
            flags:      MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'This faction no longer exists.' }] }],
        } as never);
        return;
    }

    await interaction.editReply({
        flags:      MessageFlags.IsComponentsV2,
        components: buildViewMembersComponents(faction, 0),
    } as never);
}

export async function handleViewMembersPage(interaction: ButtonInteraction): Promise<void> {
    const parts     = interaction.customId.split(':');
    const factionId = parts[1];
    const page      = parseInt(parts[2] ?? '0', 10);

    const faction = await fetchFactionWithMembers(factionId);

    if (!faction || faction.guildId !== interaction.guildId) {
        await interaction.reply({
            flags:      MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'This faction no longer exists.' }] }],
        } as never);
        return;
    }

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: buildViewMembersComponents(faction, page),
    } as never);
}
