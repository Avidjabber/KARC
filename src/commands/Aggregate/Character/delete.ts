import { ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { buildPickList } from '../../../core/pagination.js';
import { db } from '../../../db/index.js';

export function buildDeleteConfirmation(character: {
    id: string;
    name: string;
    factionMemberships: Array<{ faction: { name: string }; factionRole: { name: string } }>;
}): object {
    const warning = character.factionMemberships.length > 0
        ? `\n-# This will also remove them from: ${character.factionMemberships.map(m => `**${m.factionRole.name}** in **${m.faction.name}**`).join(', ')} (Discord roles included).`
        : '';

    return {
        type:       17,
        components: [
            { type: 10, content: `Are you sure you want to delete **${character.name}**?${warning}` },
            { type: 1,  components: [
                { type: 2, style: 4, label: 'Delete',  custom_id: `character_delete_confirm:${character.id}` },
                { type: 2, style: 2, label: 'Cancel', custom_id: 'character_delete_cancel' },
            ]},
        ],
    };
}

/** The caller's own characters in this server, with the faction roles deleting them would drop. */
export function fetchDeletableCharacters(guildId: string, userId: string) {
    return db.character.findMany({
        where:   { guildId, userId },
        orderBy: { name: 'asc' },
        include: {
            factionMemberships: {
                include: {
                    faction:     { select: { name: true } },
                    factionRole: { select: { name: true } },
                },
            },
        },
    });
}

export function buildDeletePickList(characters: Array<{ id: string; name: string; factionMemberships: unknown[] }>, page: number): unknown[] {
    return buildPickList({
        header: '## Delete a Character\n-# Choose which of your characters to delete.',
        items:  characters.map(c => ({
            text:     `### ${c.name}\n-# ${c.factionMemberships.length > 0 ? `${c.factionMemberships.length} role(s)` : 'No roles'}`,
            customId: `character_delete_pick:${c.id}`,
            label:    'Delete',
            style:    4,
        })),
        page,
        pageId: p => `character_delete_page:${p}`,
    });
}

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const characters = await fetchDeletableCharacters(interaction.guildId!, interaction.user.id);

    if (characters.length === 0) {
        await interaction.editReply({
            flags:      MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'You do not have any characters in this server.' }] }],
        } as never);
        return;
    }

    await interaction.editReply({
        flags:      MessageFlags.IsComponentsV2,
        components: characters.length === 1 ? [buildDeleteConfirmation(characters[0])] : buildDeletePickList(characters, 0),
    } as never);
}
