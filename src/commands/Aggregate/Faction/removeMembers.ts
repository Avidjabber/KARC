import { ChatInputCommandInteraction, Guild, MessageFlags } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { buildPagedPanel } from '../../../core/pagination.js';
import { fetchOwnerLabels } from '../../../core/memberDisplay.js';
import { isServerAdmin } from '../../../core/permissions.js';
import { db } from '../../../db/index.js';
import { buildFactionPickerComponents } from './factionPicker.js';

const PAGE_SIZE = 10;
// Discord caps a message at 4000 characters of text across all text displays — keep each entry well under 4000 / PAGE_SIZE.
const ENTRY_MAX_LENGTH = 360;

type Caller = { userId: string; isAdmin: boolean };

export function callerFrom(interaction: Parameters<typeof isServerAdmin>[0] & { user: { id: string } }): Caller {
    return { userId: interaction.user.id, isAdmin: isServerAdmin(interaction) };
}

/** Factions the caller may remove members from: all of them for server admins, otherwise ones they own or hold Can Manage Faction / Can Manage Assignments in. */
export function fetchManageableFactions(guildId: string, caller: Caller) {
    return db.faction.findMany({
        where: caller.isAdmin
            ? { guildId }
            : {
                guildId,
                OR: [
                    { ownerId: caller.userId },
                    { members: { some: { userId: caller.userId, factionRole: { canManageFaction: true } } } },
                    { members: { some: { userId: caller.userId, factionRole: { canManageAssignments: true } } } },
                ],
            },
        select:  { id: true, codeName: true, name: true },
        orderBy: { name: 'asc' },
    });
}

/**
 * What the caller may remove in a faction: everyone (admin, owner, Can Manage Faction), or — via Can Manage
 * Assignments — only characters ranked strictly below `maxRank`. Null if neither.
 */
export type RemoveAccess = { full: true } | { full: false; maxRank: number };

export async function getRemoveAccess(factionId: string, guildId: string, caller: Caller): Promise<RemoveAccess | null> {
    const faction = await db.faction.findUnique({ where: { id: factionId } });
    if (!faction || faction.guildId !== guildId) return null;
    if (caller.isAdmin || faction.ownerId === caller.userId) return { full: true };

    const manageFaction = await db.factionRoleMember.findFirst({
        where: { factionId, userId: caller.userId, factionRole: { canManageFaction: true } },
    });
    if (manageFaction) return { full: true };

    const assignments = await db.factionRoleMember.findFirst({
        where:   { factionId, userId: caller.userId, factionRole: { canManageAssignments: true } },
        orderBy: { factionRole: { position: 'desc' } },
        include: { factionRole: true },
    });
    return assignments ? { full: false, maxRank: assignments.factionRole.position } : null;
}

export function canRemoveAtRank(access: RemoveAccess, position: number): boolean {
    return access.full || position < access.maxRank;
}

/** Paginated list of every character in a faction, each with a Remove button (disabled where `access` doesn't reach). Returns null if the faction is gone. */
export async function buildRemoveMembersComponents(guild: Guild, factionId: string, page: number, access: RemoveAccess): Promise<unknown[] | null> {
    const faction = await db.faction.findUnique({ where: { id: factionId } });
    if (!faction || faction.guildId !== guild.id) return null;

    const total      = await db.factionRoleMember.count({ where: { factionId } });
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const safePage   = Math.min(Math.max(page, 0), totalPages - 1);

    const members = await db.factionRoleMember.findMany({
        where:   { factionId },
        orderBy: [{ factionRole: { position: 'desc' } }, { character: { name: 'asc' } }, { id: 'asc' }],
        skip:    safePage * PAGE_SIZE,
        take:    PAGE_SIZE,
        include: {
            character: { select: { name: true } },
            factionRole: { select: { name: true, position: true } },
        },
    });

    const ownerLabels = await fetchOwnerLabels(guild, members.map(m => m.userId));

    const inner: unknown[] = [
        { type: 10, content: `## Remove Members — ${faction.name}\n-# ${faction.codeName} · ${total} member(s)${access.full ? '' : `\n-# You can remove characters ranked below **Rank ${access.maxRank}**.`}` },
        { type: 14, divider: true },
    ];

    if (members.length === 0) {
        inner.push({ type: 10, content: '*No members in this faction.*' });
    } else {
        for (const m of members) {
            const text = `### ${m.character.name}\n**${m.factionRole.name}** (Rank ${m.factionRole.position})\n${ownerLabels.get(m.userId)}`;
            inner.push({
                type:       9,
                components: [{ type: 10, content: text.slice(0, ENTRY_MAX_LENGTH) }],
                accessory:  { type: 2, style: 4, label: 'Remove', custom_id: `faction_removemembers_remove:${m.id}`, disabled: !canRemoveAtRank(access, m.factionRole.position) },
            });
        }
    }

    const components = buildPagedPanel(inner, safePage, totalPages, p => `faction_removemembers_page:${factionId}:${p}`);

    return components;
}

export function buildRemoveMemberConfirmation(member: {
    id:        string;
    userId:    string;
    character: { name: string };
    factionRole: { name: string };
    faction:     { name: string };
}): object {
    return {
        type:       17,
        components: [
            { type: 10, content: `Are you sure you want to remove **${member.character.name}** (owned by <@${member.userId}>) from **${member.factionRole.name}** in **${member.faction.name}**?\n-# Their faction role and faction tag will be removed on Discord, where the owner is still a server member. The character itself is not deleted.` },
            { type: 1,  components: [
                { type: 2, style: 4, label: 'Remove', custom_id: `faction_removemembers_confirm:${member.id}` },
                { type: 2, style: 2, label: 'Cancel', custom_id: 'faction_removemembers_cancel' },
            ]},
        ],
    };
}

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const guildId = interaction.guildId!;
    const caller  = callerFrom(interaction);
    const factions  = await fetchManageableFactions(guildId, caller);

    if (factions.length === 0) {
        await interaction.editReply({
            flags:      MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'You do not own or manage any factions in this server.' }] }],
        } as never);
        return;
    }

    if (factions.length === 1) {
        const access = (await getRemoveAccess(factions[0].id, guildId, caller))!;
        await interaction.editReply({
            flags:      MessageFlags.IsComponentsV2,
            components: (await buildRemoveMembersComponents(interaction.guild!, factions[0].id, 0, access))!,
        } as never);
        return;
    }

    await interaction.editReply({
        flags:      MessageFlags.IsComponentsV2,
        components: buildFactionPickerComponents(factions, 0, 'removemembers'),
    } as never);
}
