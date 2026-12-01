import { ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { buildPickList } from '../../../core/pagination.js';
import { db } from '../../../db/index.js';

export type CharacterForCard = {
    name:    string;
    bio:     string | null;
    userId:  string;
    career:    { value: string } | null;
    residence: { value: string } | null;
    factionMemberships: Array<{
        faction:     { name: string };
        factionRole: { name: string; subName: string | null };
    }>;
    businessEmployment: Array<{
        business:     { name: string };
        businessRole: { name: string; subName: string | null };
    }>;
};

export function buildInfoCardComponents(character: CharacterForCard): unknown[] {
    const careerText    = character.career ? character.career.value : 'None';
    const residenceText = character.residence ? character.residence.value : 'None';
    const bioText       = character.bio ? character.bio : '*No bio set.*';

    const rankLine = (group: string, rank: { name: string; subName: string | null }) => `**${group}**: ${rank.name}${rank.subName ? ` - *${rank.subName}*` : ''}`;
    const membershipLines = [
        ...character.factionMemberships.map(m => rankLine(m.faction.name, m.factionRole)),
        ...character.businessEmployment.map(e => rankLine(e.business.name, e.businessRole)),
    ];
    if (membershipLines.length === 0) membershipLines.push('*Not currently in any factions or businesses.*');

    return [{
        type:       17,
        components: [
            { type: 10, content: `## ${character.name}` },
            { type: 10, content: `*${careerText}* - **${residenceText}**` },
            { type: 14, divider: true },
            { type: 10, content: bioText },
            { type: 14, divider: true },
            { type: 10, content: membershipLines.join('\n') },
            { type: 14, divider: true },
            { type: 10, content: `-# Owner: <@${character.userId}>` },
        ],
    }];
}

export const characterInclude = {
    career:    { select: { value: true } },
    residence: { select: { value: true } },
    factionMemberships: {
        include: {
            faction:     { select: { name: true } },
            factionRole: { select: { name: true, subName: true } },
        },
    },
    businessEmployment: {
        include: {
            business:     { select: { name: true } },
            businessRole: { select: { name: true, subName: true } },
        },
    },
} as const;

export function fetchCharactersForInfo(guildId: string, userId: string) {
    return db.character.findMany({
        where:   { guildId, userId },
        orderBy: { name: 'asc' },
        include: characterInclude,
    });
}

export function buildInfoPickList(characters: Array<{ id: string; name: string; career: { value: string } | null }>, targetUserId: string, isSelf: boolean, page: number): unknown[] {
    return buildPickList({
        header: isSelf ? '## Your Characters\n-# Choose a character to view.' : `## Characters\n-# Choose one of <@${targetUserId}>'s characters to view.`,
        items:  characters.map(c => ({
            text:     c.career ? `### ${c.name}\n-# ${c.career.value}` : `### ${c.name}`,
            customId: `character_info_pick:${c.id}`,
            label:    'View',
        })),
        page,
        pageId: p => `character_info_page:${targetUserId}:${p}`,
    });
}

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const targetUser = interaction.options.getUser('user') ?? interaction.user;
    const isSelf     = targetUser.id === interaction.user.id;
    const characters = await fetchCharactersForInfo(interaction.guildId!, targetUser.id);

    if (characters.length === 0) {
        const content = isSelf
            ? 'You do not have any characters in this server yet.'
            : `${targetUser} does not have any characters in this server.`;
        await interaction.editReply({
            flags:      MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content }] }],
        } as never);
        return;
    }

    await interaction.editReply({
        flags:      MessageFlags.IsComponentsV2,
        components: characters.length === 1 ? buildInfoCardComponents(characters[0]) : buildInfoPickList(characters, targetUser.id, isSelf, 0),
    } as never);
}
