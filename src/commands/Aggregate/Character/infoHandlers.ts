import { ButtonInteraction, MessageFlags } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { db } from '../../../db/index.js';
import { buildInfoCardComponents, buildInfoPickList, characterInclude, fetchCharactersForInfo } from './info.js';

// customId: character_info_page:<targetUserId>:<page>
export async function handleCharacterInfoPage(interaction: ButtonInteraction): Promise<void> {
    const [, targetUserId, pageStr] = interaction.customId.split(':');
    const characters = await fetchCharactersForInfo(interaction.guildId!, targetUserId);

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: characters.length === 0
            ? [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'That member no longer has any characters in this server.' }] }]
            : buildInfoPickList(characters, targetUserId, targetUserId === interaction.user.id, parseInt(pageStr ?? '0', 10)),
    } as never);
}

// customId: character_info_pick:<characterId>
export async function handleCharacterInfoPick(interaction: ButtonInteraction): Promise<void> {
    const characterId = interaction.customId.slice('character_info_pick:'.length);
    const guildId      = interaction.guildId!;

    const character = await db.character.findUnique({
        where:   { id: characterId },
        include: characterInclude,
    });

    if (!character || character.guildId !== guildId) {
        await interaction.update({
            flags:      MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'That character no longer exists.' }] }],
        } as never);
        return;
    }

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: buildInfoCardComponents(character),
    } as never);
}
