import { ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { buildPickList } from '../../../core/pagination.js';
import { isServerAdmin } from '../../../core/permissions.js';
import { db } from '../../../db/index.js';
import { buildEditPanelComponents } from './editPanel.js';
import { startEditSession } from './editShared.js';

export function fetchCharactersForEdit(guildId: string, userId: string) {
    return db.character.findMany({
        where:   { guildId, userId },
        orderBy: { name: 'asc' },
        include: {
            career:    { select: { id: true, value: true } },
            residence: { select: { id: true, value: true } },
        },
    });
}

export function buildEditPickList(characters: Array<{ id: string; name: string; bio: string | null }>, targetUserId: string, isSelf: boolean, page: number): unknown[] {
    return buildPickList({
        header: isSelf ? '## Edit a Character\n-# Choose which of your characters to edit.' : `## Edit a Character\n-# Choose one of <@${targetUserId}>'s characters to edit.`,
        items:  characters.map(c => ({
            text:     c.bio ? `### ${c.name}\n-# ${c.bio.slice(0, 100)}` : `### ${c.name}`,
            customId: `character_edit_pick:${c.id}`,
            label:    'Edit',
        })),
        page,
        pageId: p => `character_edit_page:${targetUserId}:${p}`,
    });
}

export const ADMIN_ONLY = [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'Only an Administrator can edit another member\'s characters.' }] }];

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const targetUser = interaction.options.getUser('user') ?? interaction.user;
    const isSelf     = targetUser.id === interaction.user.id;

    if (!isSelf && !isServerAdmin(interaction)) {
        await interaction.reply({ flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2, components: ADMIN_ONLY } as never);
        return;
    }

    const characters = await fetchCharactersForEdit(interaction.guildId!, targetUser.id);

    if (characters.length === 0) {
        const content = isSelf
            ? 'You do not have any characters in this server yet. Use `/character create` first.'
            : `${targetUser} does not have any characters in this server.`;
        await interaction.reply({
            flags:      MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content }] }],
        } as never);
        return;
    }

    if (characters.length === 1) {
        const { sessionId, session } = startEditSession(characters[0]);
        await interaction.reply({
            flags:      MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
            components: buildEditPanelComponents({ sessionId, ...session.draft }),
        } as never);
        return;
    }

    await interaction.reply({
        flags:      MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
        components: buildEditPickList(characters, targetUser.id, isSelf, 0),
    } as never);
}

/** For the edit picker's page buttons: whether the caller may browse `targetUserId`'s characters. */
export function canEditCharactersOf(interaction: Parameters<typeof isServerAdmin>[0] & { user: { id: string } }, targetUserId: string): boolean {
    return targetUserId === interaction.user.id || isServerAdmin(interaction);
}
