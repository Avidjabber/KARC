import { ButtonInteraction, MessageFlags } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { removeUnheldDiscordRoles } from '../../../core/discordRoleCleanup.js';
import { db } from '../../../db/index.js';
import { buildDeleteConfirmation, buildDeletePickList, fetchDeletableCharacters } from './delete.js';
import { syncCharacterLookupTags } from './lookupTagSync.js';

// customId: character_delete_page:<page>
export async function handleCharacterDeletePage(interaction: ButtonInteraction): Promise<void> {
    const page       = parseInt(interaction.customId.split(':')[1] ?? '0', 10);
    const characters = await fetchDeletableCharacters(interaction.guildId!, interaction.user.id);

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: characters.length === 0
            ? [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'You do not have any characters in this server.' }] }]
            : buildDeletePickList(characters, page),
    } as never);
}

// customId: character_delete_pick:<characterId>
export async function handleCharacterDeletePick(interaction: ButtonInteraction): Promise<void> {
    const characterId = interaction.customId.slice('character_delete_pick:'.length);
    const userId      = interaction.user.id;
    const guildId     = interaction.guildId!;

    const character = await db.character.findUnique({
        where:   { id: characterId },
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

    if (!character || character.guildId !== guildId || character.userId !== userId) {
        await interaction.update({
            flags:      MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'That character no longer exists.' }] }],
        } as never);
        return;
    }

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: [buildDeleteConfirmation(character)],
    } as never);
}

// customId: character_delete_confirm:<characterId>
export async function handleCharacterDeleteConfirm(interaction: ButtonInteraction): Promise<void> {
    const characterId = interaction.customId.slice('character_delete_confirm:'.length);
    const userId       = interaction.user.id;
    const guildId      = interaction.guildId!;

    const character = await db.character.findUnique({
        where:   { id: characterId },
        include: {
            career:    { select: { id: true, value: true } },
            residence: { select: { id: true, value: true } },
            factionMemberships: { include: { faction: true, factionRole: true } },
            businessEmployment: { include: { business: true, businessRole: true } },
        },
    });

    if (!character || character.guildId !== guildId || character.userId !== userId) {
        await interaction.update({
            flags:      MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'That character no longer exists.' }] }],
        } as never);
        return;
    }

    // Cascades to this character's faction memberships and business jobs.
    await db.character.delete({ where: { id: characterId } });

    // Drop the rank and group Discord roles it held — except any another of the owner's characters still holds.
    await removeUnheldDiscordRoles(
        interaction.guild!, character.userId,
        [
            ...character.factionMemberships.flatMap(m => [m.factionRole.discordRoleId, m.faction.discordRoleId]),
            ...character.businessEmployment.flatMap(e => [e.businessRole.discordRoleId, e.business.discordRoleId]),
        ],
        `KARC: character ${character.name} deleted`,
    );

    // Best-effort — drop Career/Residence tags no other character of theirs still carries.
    try {
        await syncCharacterLookupTags(
            interaction.guild!, guildId, userId,
            { career: character.career, residence: character.residence },
            { career: null, residence: null },
        );
    } catch (err) {
        console.error('[character delete confirm] lookup tag sync failed:', err);
    }

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: [{
            type:         17,
            accent_color: colors.success,
            components:   [{ type: 10, content: `**${character.name}** has been deleted.` }],
        }],
    } as never);
}

export async function handleCharacterDeleteCancel(interaction: ButtonInteraction): Promise<void> {
    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: [{ type: 17, components: [{ type: 10, content: 'Cancelled.' }] }],
    } as never);
}
