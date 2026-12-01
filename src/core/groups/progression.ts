import { ButtonInteraction, ChatInputCommandInteraction, Guild, MessageFlags } from 'discord.js';
import { colors } from '../colors.js';
import { removeUnheldDiscordRoles } from '../discordRoleCleanup.js';
import { buildPickList } from '../pagination.js';
import { adapterFor, GroupAdapter, MembershipDetail } from './adapter.js';
import { Caller, GroupAccess, getGroupAccess, loadGroupAccess, reaches } from './access.js';
import { addRoles } from './discord.js';

// /faction|business promote @user and demote @user. Promotion follows a rank's "promotes to" links;
// demotion follows the same links backwards. Flow: which character (skipped if only one) → which rank
// (skipped if the path has only one step). Limited access (Can Manage Assignments / Employees) needs both
// the current and the new rank below the caller's own. Ids: pd_<step>:<kind>:...

type Direction = 'up' | 'down';
type Actor     = Caller & { guild: Guild | null };

const TEXT: Record<Direction, { verb: string; Verb: string; done: string; end: string }> = {
    up:   { verb: 'promote', Verb: 'Promote', done: 'promoted', end: 'top' },
    down: { verb: 'demote',  Verb: 'Demote',  done: 'demoted',  end: 'bottom' },
};

function errorComponents(content: string): unknown[] {
    return [{ type: 17, accent_color: colors.error, components: [{ type: 10, content }] }];
}

const NO_ACCESS = 'This no longer exists, or you can no longer do this.';

/** The target user's memberships the caller may act on — group access that reaches their current rank. */
async function actionableMemberships(adapter: GroupAdapter, caller: Caller, targetUserId: string): Promise<{ all: MembershipDetail[]; allowed: MembershipDetail[] }> {
    const all     = await adapter.listUserMemberships(caller.guildId!, targetUserId);
    const access  = new Map<string, GroupAccess | null>();
    const allowed: MembershipDetail[] = [];

    for (const m of all) {
        if (!access.has(m.groupId)) {
            const group = await adapter.getGroup(m.groupId);
            access.set(m.groupId, group ? await getGroupAccess(adapter, group, caller) : null);
        }
        const a = access.get(m.groupId);
        if (a && reaches(a, m.rank.position)) allowed.push(m);
    }
    return { all, allowed };
}

// ── Step 1: character ──────────────────────────────────────────────────────────

async function memberStep(adapter: GroupAdapter, caller: Actor, dir: Direction, targetUserId: string, page: number): Promise<unknown[]> {
    const { all, allowed } = await actionableMemberships(adapter, caller, targetUserId);
    const text = TEXT[dir];

    if (all.length === 0)     return errorComponents(`<@${targetUserId}> has no characters in any ${adapter.noun} in this server.`);
    if (allowed.length === 0) return errorComponents(`You do not have permission to ${text.verb} any of <@${targetUserId}>'s characters.`);
    if (allowed.length === 1) return rankStep(adapter, caller, dir, allowed[0].id, 0);

    return buildPickList({
        header: `## ${text.Verb} <@${targetUserId}>\n-# Choose which character to ${text.verb}.`,
        items:  allowed.map(m => ({ text: `### ${m.characterName}\n-# **${m.rank.name}** in ${m.groupName}`, customId: `pd_mem:${adapter.kind}:${dir}:${m.id}` })),
        page,
        pageId: p => `pd_page:${adapter.kind}:${dir}:${targetUserId}:${p}`,
    });
}

// ── Step 2: rank ───────────────────────────────────────────────────────────────

/** The membership, its group access, and the ranks one step along its path in `dir`. */
async function loadPath(adapter: GroupAdapter, caller: Caller, dir: Direction, membershipId: string) {
    const membership = await adapter.getMembership(membershipId);
    if (!membership) return null;
    const ctx = await loadGroupAccess(adapter, membership.groupId, caller);
    if (!ctx || !reaches(ctx.access, membership.rank.position)) return null;

    const ranks   = await adapter.listRanks(membership.groupId);
    const current = ranks.find(r => r.id === membership.rankId);
    if (!current) return null;

    const nextIds    = dir === 'up' ? current.leadsTo : current.reachedFrom;
    const candidates = ranks.filter(r => nextIds.includes(r.id));
    return { membership, ...ctx, candidates };
}

async function rankStep(adapter: GroupAdapter, caller: Actor, dir: Direction, membershipId: string, page: number): Promise<unknown[]> {
    const path = await loadPath(adapter, caller, dir, membershipId);
    if (!path) return errorComponents(NO_ACCESS);

    const { membership, group, access, candidates } = path;
    const text = TEXT[dir];

    if (candidates.length === 0) {
        return [{ type: 17, accent_color: colors.warning, components: [{ type: 10, content:
            `**${membership.characterName}** is already at the ${text.end} of their path (**${membership.rank.name}**) in **${group.name}**.\n-# Promotions are set up with \`/${adapter.noun} ranks\`.` }] }];
    }

    const allowed = candidates.filter(r => reaches(access, r.position));
    if (allowed.length === 0) return errorComponents(`You can only ${text.verb} into ranks below your own.`);
    if (candidates.length === 1) return applyMove(adapter, caller, dir, membershipId, allowed[0].id);

    return buildPickList({
        header: `## ${text.Verb} ${membership.characterName}\n-# Currently **${membership.rank.name}** in ${group.name}. Choose the new rank.`,
        items:  candidates.map(r => ({
            text:     `### ${r.position} — ${r.name}${r.subName ? ` - *${r.subName}*` : ''}`,
            customId: `pd_to:${adapter.kind}:${dir}:${membershipId}:${r.id}`,
            disabled: !reaches(access, r.position),
        })),
        page,
        pageId: p => `pd_topage:${adapter.kind}:${dir}:${membershipId}:${p}`,
    });
}

// ── Apply ──────────────────────────────────────────────────────────────────────

async function applyMove(adapter: GroupAdapter, caller: Actor, dir: Direction, membershipId: string, rankId: string): Promise<unknown[]> {
    const path = await loadPath(adapter, caller, dir, membershipId);
    if (!path) return errorComponents(NO_ACCESS);

    const { membership, group, access, candidates } = path;
    const target = candidates.find(r => r.id === rankId);
    if (!target) return errorComponents(`That rank is no longer one step ${dir === 'up' ? 'above' : 'below'} **${membership.rank.name}**.`);
    if (!reaches(access, target.position)) return errorComponents(`You can only ${TEXT[dir].verb} into ranks below your own.`);

    await adapter.moveMembership(membershipId, rankId);

    const reason = `KARC: ${membership.characterName} ${TEXT[dir].done} to ${target.name} in ${group.name}`;
    await removeUnheldDiscordRoles(caller.guild!, membership.userId, [membership.rank.discordRoleId], reason);
    const ok = await addRoles(caller.guild!, membership.userId, [target.discordRoleId], reason);

    const note = ok ? '' : '\n-# Their Discord roles could not be updated. Make sure the bot has Manage Roles permission and its role sits above these roles.';
    return [{ type: 17, accent_color: colors.success, components: [{ type: 10, content:
        `**${membership.characterName}** has been ${TEXT[dir].done} from **${membership.rank.name}** to **${target.name}** in **${group.name}**.${note}` }] }];
}

// ── Entry point and handlers ───────────────────────────────────────────────────

export async function executeProgression(adapter: GroupAdapter, interaction: ChatInputCommandInteraction, dir: Direction): Promise<void> {
    const targetUser = interaction.options.getUser('user', true);
    await interaction.editReply({ flags: MessageFlags.IsComponentsV2, components: await memberStep(adapter, interaction, dir, targetUser.id, 0) } as never);
}

async function show(interaction: ButtonInteraction, components: unknown[]): Promise<void> {
    await interaction.update({ flags: MessageFlags.IsComponentsV2, components } as never);
}

// customId: pd_page:<kind>:<dir>:<targetUserId>:<page>
export async function handleProgressionMemberPage(interaction: ButtonInteraction): Promise<void> {
    const [, kind, dir, targetUserId, pageStr] = interaction.customId.split(':');
    await show(interaction, await memberStep(adapterFor(kind), interaction, dir as Direction, targetUserId, parseInt(pageStr, 10)));
}

// customId: pd_mem:<kind>:<dir>:<membershipId>
export async function handleProgressionMemberPick(interaction: ButtonInteraction): Promise<void> {
    const [, kind, dir, membershipId] = interaction.customId.split(':');
    await show(interaction, await rankStep(adapterFor(kind), interaction, dir as Direction, membershipId, 0));
}

// customId: pd_topage:<kind>:<dir>:<membershipId>:<page>
export async function handleProgressionRankPage(interaction: ButtonInteraction): Promise<void> {
    const [, kind, dir, membershipId, pageStr] = interaction.customId.split(':');
    await show(interaction, await rankStep(adapterFor(kind), interaction, dir as Direction, membershipId, parseInt(pageStr, 10)));
}

// customId: pd_to:<kind>:<dir>:<membershipId>:<rankId>
export async function handleProgressionRankPick(interaction: ButtonInteraction): Promise<void> {
    const [, kind, dir, membershipId, rankId] = interaction.customId.split(':');
    await show(interaction, await applyMove(adapterFor(kind), interaction, dir as Direction, membershipId, rankId));
}
