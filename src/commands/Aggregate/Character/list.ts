import { ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { db } from '../../../db/index.js';

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const guildId = interaction.guildId!;
    const userId  = interaction.user.id;

    const characters = await db.character.findMany({
        where:   { guildId, userId },
        orderBy: { name: 'asc' },
        include: {
            factionMemberships: {
                include: {
                    faction:     { select: { name: true, codeName: true } },
                    factionRole: { select: { name: true, position: true } },
                },
            },
            businessEmployment: {
                include: {
                    business:     { select: { name: true } },
                    businessRole: { select: { name: true } },
                },
            },
        },
    });

    if (characters.length === 0) {
        await interaction.editReply({
            flags:      MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'You do not have any characters in this server yet. Use `/character create` to make one.' }] }],
        } as never);
        return;
    }

    const inner: unknown[] = [
        { type: 10, content: '## Your Characters' },
        { type: 14, divider: true },
    ];

    for (const c of characters) {
        const held = [
            ...c.factionMemberships.map(m => `${m.factionRole.name} in **${m.faction.name}**`),
            ...c.businessEmployment.map(e => `${e.businessRole.name} at **${e.business.name}**`),
        ];
        const roles = held.length > 0 ? held.join('\n') : '*Not currently holding any rank.*';
        const bioLine = c.bio ? `\n-# ${c.bio}` : '';
        inner.push({ type: 10, content: `**${c.name}**${bioLine}\n${roles}` });
    }

    await interaction.editReply({
        flags:      MessageFlags.IsComponentsV2,
        components: [{ type: 17, components: inner }],
    } as never);
}
