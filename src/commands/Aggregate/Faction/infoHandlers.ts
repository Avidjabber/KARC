import { ButtonInteraction, MessageFlags } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { db } from '../../../db/index.js';
import { buildInfoComponents, buildStatsComponents, fetchInfoFaction } from './info.js';

export async function handleFactionInfoPage(interaction: ButtonInteraction): Promise<void> {
    const parts     = interaction.customId.split(':');
    const factionId = parts[1];
    const page      = parseInt(parts[2] ?? '0', 10);

    const faction = await fetchInfoFaction(factionId);

    if (!faction || faction.guildId !== interaction.guildId) {
        await interaction.update({
            flags:      MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'This faction no longer exists.' }] }],
        } as never);
        return;
    }

    const components = await buildInfoComponents(interaction.guild!, faction, page);
    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components,
    } as never);
}

export async function handleFactionInfoStats(interaction: ButtonInteraction): Promise<void> {
    const factionId = interaction.customId.split(':')[1];

    const faction = await db.faction.findUnique({
        where:   { id: factionId },
        include: {
            roles: {
                orderBy: { position: 'desc' },
                include: { _count: { select: { members: true } } },
            },
        },
    });

    if (!faction || faction.guildId !== interaction.guildId) {
        await interaction.update({
            flags:      MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'This faction no longer exists.' }] }],
        } as never);
        return;
    }

    const components = await buildStatsComponents(interaction.guild!, faction);
    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components,
    } as never);
}

export async function handleFactionInfoDone(interaction: ButtonInteraction): Promise<void> {
    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: [{ type: 17, components: [{ type: 10, content: '-# Faction info closed.' }] }],
    } as never);
}
