import { ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { MAX_CHARACTERS_PER_USER } from '../../../core/config.js';
import { db } from '../../../db/index.js';
import { buildEditPanelComponents } from './editPanel.js';
import { createNewSession } from './editShared.js';

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const guildId = interaction.guildId!;
    const userId  = interaction.user.id;

    const count = await db.character.count({ where: { guildId, userId } });
    if (count >= MAX_CHARACTERS_PER_USER) {
        await interaction.reply({
            flags:      MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: `You already have the maximum of ${MAX_CHARACTERS_PER_USER} characters in this server. Delete one with \`/character delete\` to make room.` }] }],
        } as never);
        return;
    }

    const { sessionId, session } = createNewSession(guildId, userId);

    await interaction.reply({
        flags:      MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
        components: buildEditPanelComponents({ sessionId, ...session.draft }),
    } as never);
}
