import { ButtonInteraction, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { db } from '../../db/index.js';
import { colors } from '../colors.js';
import { removeUnheldDiscordRoles } from '../discordRoleCleanup.js';
import { buildPickList } from '../pagination.js';
import { adapterFor, GroupAdapter, GroupKind } from './adapter.js';
import { Caller, listAccessibleGroups, loadGroupAccess, reaches } from './access.js';
import { addRoles } from './discord.js';

// /faction assign @user and /business hire @user — group → character → rank. The group and character lists
// are skipped when there's only one choice; the rank is always picked explicitly. Every step re-checks
// permissions, since state travels in the button ids. Ids: as_<step>:<kind>:...

const TEXT: Record<GroupKind, { verb: string; Verb: string; done: string; moveExisting: boolean }> = {
    // A faction character already holding a rank is moved to the new one; a business character already
    // employed there is blocked (rank changes go through promote/demote).
    faction:  { verb: 'assign', Verb: 'Assign', done: 'assigned to',  moveExisting: true },
    business: { verb: 'hire',   Verb: 'Hire',   done: 'hired at',     moveExisting: false },
};

function errorComponents(content: string): unknown[] {
    return [{ type: 17, accent_color: colors.error, components: [{ type: 10, content }] }];
}

const NO_ACCESS = 'This no longer exists, or you can no longer do this.';

// ── Step 1: group ──────────────────────────────────────────────────────────────

async function groupStep(adapter: GroupAdapter, caller: Caller, targetUserId: string, page: number): Promise<unknown[]> {
    const groups = await listAccessibleGroups(adapter, caller);
    const text   = TEXT[adapter.kind];
    if (groups.length === 0) return errorComponents(`You do not own or manage any ${adapter.noun === 'business' ? 'businesses' : 'factions'} you can ${text.verb} for in this server.`);
    if (groups.length === 1) return characterStep(adapter, caller, groups[0].id, targetUserId, 0);

    return buildPickList({
        header: `## ${text.Verb} <@${targetUserId}>\n-# Choose the ${adapter.noun}.`,
        items:  groups.map(g => ({ text: `### ${g.name}\n-# ${g.codeName}`, customId: `as_grp:${adapter.kind}:${targetUserId}:${g.id}` })),
        page,
        pageId: p => `as_grppage:${adapter.kind}:${targetUserId}:${p}`,
    });
}

// ── Step 2: character ──────────────────────────────────────────────────────────

async function characterStep(adapter: GroupAdapter, caller: Caller, groupId: string, targetUserId: string, page: number): Promise<unknown[]> {
    const ctx = await loadGroupAccess(adapter, groupId, caller);
    if (!ctx) return errorComponents(NO_ACCESS);

    const characters = await db.character.findMany({ where: { guildId: ctx.group.guildId, userId: targetUserId }, orderBy: { name: 'asc' } });
    if (characters.length === 0) return errorComponents(`<@${targetUserId}> does not have any characters in this server.`);

    const memberships = await adapter.listUserMemberships(ctx.group.guildId, targetUserId);
    const current     = new Map(memberships.filter(m => m.groupId === groupId).map(m => [m.characterId, m]));
    const text        = TEXT[adapter.kind];

    if (characters.length === 1) {
        const [c] = characters;
        const held = current.get(c.id);
        if (held && !text.moveExisting) return errorComponents(`**${c.name}** already works at **${ctx.group.name}** as **${held.rank.name}**.`);
        return rankStep(adapter, caller, groupId, c.id, 0);
    }

    return buildPickList({
        header: `## ${text.Verb} — ${ctx.group.name}\n-# Choose which of <@${targetUserId}>'s characters to ${text.verb}.`,
        items:  characters.map(c => {
            const held = current.get(c.id);
            return {
                text:     held ? `### ${c.name}\n-# Currently **${held.rank.name}** here` : `### ${c.name}`,
                customId: `as_char:${adapter.kind}:${groupId}:${c.id}`,
                disabled: !!held && !text.moveExisting,
            };
        }),
        page,
        pageId: p => `as_charpage:${adapter.kind}:${groupId}:${targetUserId}:${p}`,
    });
}

// ── Step 3: rank ───────────────────────────────────────────────────────────────

async function rankStep(adapter: GroupAdapter, caller: Caller, groupId: string, characterId: string, page: number): Promise<unknown[]> {
    const ctx = await loadGroupAccess(adapter, groupId, caller);
    if (!ctx) return errorComponents(NO_ACCESS);

    const character = await db.character.findUnique({ where: { id: characterId } });
    if (!character || character.guildId !== ctx.group.guildId) return errorComponents('That character no longer exists.');

    const ranks = await adapter.listRanks(groupId);
    if (ranks.length === 0) return errorComponents(`**${ctx.group.name}** has no ranks yet — create some with \`/${adapter.noun} ranks\`.`);

    const { access } = ctx;
    if (!ranks.some(r => reaches(access, r.position))) {
        return errorComponents(`There are no ranks in **${ctx.group.name}** below your own that you can ${TEXT[adapter.kind].verb} into.`);
    }

    const held      = await adapter.findMembership(groupId, characterId);
    const limitNote = access.full ? '' : `\n-# You can only choose ranks below **Rank ${access.maxRank}**.`;
    return buildPickList({
        header: `## ${TEXT[adapter.kind].Verb} ${character.name} — ${ctx.group.name}\n-# Choose their rank.${limitNote}`,
        items:  ranks.map(r => ({
            text:     `### ${r.position} — ${r.name}${r.subName ? ` - *${r.subName}*` : ''}${held?.rankId === r.id ? '\n-# Current rank' : ''}`,
            customId: `as_rank:${adapter.kind}:${characterId}:${r.id}`,
            disabled: !reaches(access, r.position) || held?.rankId === r.id || (!!held && !access.full && !reaches(access, held.rank.position)),
        })),
        page,
        pageId: p => `as_rankpage:${adapter.kind}:${groupId}:${characterId}:${p}`,
    });
}

// ── Entry point and handlers ───────────────────────────────────────────────────

export async function executeAssign(adapter: GroupAdapter, interaction: ChatInputCommandInteraction): Promise<void> {
    const targetUser = interaction.options.getUser('user', true);
    const member     = await interaction.guild!.members.fetch(targetUser.id).catch(() => null);

    const components = member
        ? await groupStep(adapter, interaction, targetUser.id, 0)
        : errorComponents(`<@${targetUser.id}> is not a member of this server.`);

    await interaction.editReply({ flags: MessageFlags.IsComponentsV2, components } as never);
}

async function show(interaction: ButtonInteraction, components: unknown[]): Promise<void> {
    await interaction.update({ flags: MessageFlags.IsComponentsV2, components } as never);
}

// customId: as_grppage:<kind>:<targetUserId>:<page>
export async function handleAssignGroupPage(interaction: ButtonInteraction): Promise<void> {
    const [, kind, targetUserId, pageStr] = interaction.customId.split(':');
    await show(interaction, await groupStep(adapterFor(kind), interaction, targetUserId, parseInt(pageStr, 10)));
}

// customId: as_grp:<kind>:<targetUserId>:<groupId>
export async function handleAssignGroupPick(interaction: ButtonInteraction): Promise<void> {
    const [, kind, targetUserId, groupId] = interaction.customId.split(':');
    await show(interaction, await characterStep(adapterFor(kind), interaction, groupId, targetUserId, 0));
}

// customId: as_charpage:<kind>:<groupId>:<targetUserId>:<page>
export async function handleAssignCharacterPage(interaction: ButtonInteraction): Promise<void> {
    const [, kind, groupId, targetUserId, pageStr] = interaction.customId.split(':');
    await show(interaction, await characterStep(adapterFor(kind), interaction, groupId, targetUserId, parseInt(pageStr, 10)));
}

// customId: as_char:<kind>:<groupId>:<characterId>
export async function handleAssignCharacterPick(interaction: ButtonInteraction): Promise<void> {
    const [, kind, groupId, characterId] = interaction.customId.split(':');
    await show(interaction, await rankStep(adapterFor(kind), interaction, groupId, characterId, 0));
}

// customId: as_rankpage:<kind>:<groupId>:<characterId>:<page>
export async function handleAssignRankPage(interaction: ButtonInteraction): Promise<void> {
    const [, kind, groupId, characterId, pageStr] = interaction.customId.split(':');
    await show(interaction, await rankStep(adapterFor(kind), interaction, groupId, characterId, parseInt(pageStr, 10)));
}

// customId: as_rank:<kind>:<characterId>:<rankId>
export async function handleAssignRankPick(interaction: ButtonInteraction): Promise<void> {
    const [, kind, characterId, rankId] = interaction.customId.split(':');
    const adapter = adapterFor(kind);
    const text    = TEXT[adapter.kind];

    const rank = await adapter.getRank(rankId);
    const ctx  = rank ? await loadGroupAccess(adapter, rank.groupId, interaction) : null;
    if (!rank || !ctx) return show(interaction, errorComponents(NO_ACCESS));

    const { group, access } = ctx;
    if (!access.full && !reaches(access, rank.position)) return show(interaction, errorComponents(`You can only choose ranks below **Rank ${access.maxRank}**.`));

    const character = await db.character.findUnique({ where: { id: characterId } });
    if (!character || character.guildId !== group.guildId) return show(interaction, errorComponents('That character no longer exists.'));

    const held = await adapter.findMembership(group.id, characterId);
    let note = '';

    if (held) {
        if (!text.moveExisting) return show(interaction, errorComponents(`**${character.name}** already works at **${group.name}** as **${held.rank.name}**.`));
        if (held.rankId === rankId) return show(interaction, errorComponents(`**${character.name}** already holds **${rank.name}** in **${group.name}**.`));
        if (!reaches(access, held.rank.position)) return show(interaction, errorComponents(`**${character.name}** holds **${held.rank.name}**, which is not below your own rank.`));

        await adapter.moveMembership(held.id, rankId);
        await removeUnheldDiscordRoles(interaction.guild!, character.userId, [held.rank.discordRoleId], `KARC: ${character.name} moved to ${rank.name} in ${group.name}`);
        if (!(await addRoles(interaction.guild!, character.userId, [rank.discordRoleId], `KARC: ${character.name} moved to ${rank.name} in ${group.name}`))) note = ROLE_NOTE;

        return show(interaction, success(`**${character.name}** (owned by <@${character.userId}>) has been moved from **${held.rank.name}** to **${rank.name}** in **${group.name}**.${note}`));
    }

    try {
        await adapter.createMembership(group.id, rankId, characterId, character.userId);
    } catch (err) {
        if ((err as { code?: string }).code !== 'P2002') throw err;
        return show(interaction, errorComponents(`**${character.name}** was just added to **${group.name}** by someone else.`));
    }

    if (!(await addRoles(interaction.guild!, character.userId, [rank.discordRoleId, group.discordRoleId], `KARC: ${character.name} ${text.done} ${group.name} as ${rank.name}`))) note = ROLE_NOTE;

    await show(interaction, success(`**${character.name}** (owned by <@${character.userId}>) has been ${text.done} **${group.name}** as **${rank.name}**.${note}`));
}

const ROLE_NOTE = '\n-# Their Discord roles could not be updated. Make sure the bot has Manage Roles permission and its role sits above these roles.';

function success(content: string): unknown[] {
    return [{ type: 17, accent_color: colors.success, components: [{ type: 10, content }] }];
}
