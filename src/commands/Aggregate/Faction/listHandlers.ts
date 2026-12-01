import { ButtonInteraction, MessageFlags } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { buildInfoComponents, fetchInfoFaction } from './info.js';
import { buildFactionListComponents, fetchFactionsForList, noFactionsComponents } from './list.js';

export async function handleFactionListPage(interaction: ButtonInteraction): Promise<void> {
    const page   = parseInt(interaction.customId.split(':')[1] ?? '0', 10);
    const factions = await fetchFactionsForList(interaction.guildId!);

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: factions.length === 0 ? noFactionsComponents : buildFactionListComponents(factions, page),
    } as never);
}

export async function handleFactionListInfo(interaction: ButtonInteraction): Promise<void> {
    const factionId = interaction.customId.split(':')[1];

    const faction = await fetchInfoFaction(factionId);

    if (!faction || faction.guildId !== interaction.guildId) {
        await interaction.update({
            flags:      MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'This faction no longer exists.' }] }],
        } as never);
        return;
    }

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: await buildInfoComponents(interaction.guild!, faction, 0),
    } as never);
}
