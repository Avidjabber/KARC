import { ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { buildPickList } from '../../../core/pagination.js';
import { db } from '../../../db/index.js';

type DeletableCharacter = {
    id: string;
    name: string;
    factionMemberships: Array<{ faction: { name: string }; factionRole: { name: string } }>;
    businessEmployment: Array<{ business: { name: string }; businessRole: { name: string } }>;
};

/** "Rank in Group" for every faction and business rank the character holds. */
function heldRanks(character: DeletableCharacter): string[] {
    return [
        ...character.factionMemberships.map(m => `**${m.factionRole.name}** in **${m.faction.name}**`),
        ...character.businessEmployment.map(e => `**${e.businessRole.name}** at **${e.business.name}**`),
    ];
}

export function buildDeleteConfirmation(character: DeletableCharacter): object {
    const held    = heldRanks(character);
    const warning = held.length > 0 ? `\n-# This will also remove them from: ${held.join(', ')} (Discord roles included).` : '';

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

/** The caller's own characters in this server, with the faction and business ranks deleting them would drop. */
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
            businessEmployment: {
                include: {
                    business:     { select: { name: true } },
                    businessRole: { select: { name: true } },
                },
            },
        },
    });
}

export function buildDeletePickList(characters: DeletableCharacter[], page: number): unknown[] {
    return buildPickList({
        header: '## Delete a Character\n-# Choose which of your characters to delete.',
        items:  characters.map(c => ({
            text:     `### ${c.name}\n-# ${heldRanks(c).length > 0 ? `${heldRanks(c).length} rank(s)` : 'No ranks'}`,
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
