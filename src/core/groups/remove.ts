import { ButtonInteraction, ChatInputCommandInteraction, Guild, MessageFlags } from 'discord.js';
import { colors } from '../colors.js';
import { removeUnheldDiscordRoles } from '../discordRoleCleanup.js';
import { buildPickList } from '../pagination.js';
import { adapterFor, GroupAdapter, MembershipDetail } from './adapter.js';
import { Caller, GroupAccess, getGroupAccess, loadGroupAccess, reaches } from './access.js';

// /business fire @user — removes one of a member's characters from a group. Lists the characters the caller
// may remove (skipped if only one), then confirms. Limited access only reaches ranks below the caller's own.
// Ids: rm_<step>:<kind>:...

type Actor = Caller & { guild: Guild | null };

function errorComponents(content: string): unknown[] {
    return [{ type: 17, accent_color: colors.error, components: [{ type: 10, content }] }];
}

const NO_ACCESS = 'This character is no longer there, or you can no longer remove them.';

/** The target user's memberships the caller may remove — group access that reaches their rank. */
async function removableMemberships(adapter: GroupAdapter, caller: Caller, targetUserId: string): Promise<{ all: MembershipDetail[]; allowed: MembershipDetail[] }> {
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

/** The membership if it still exists and the caller may remove it. */
async function loadRemovable(adapter: GroupAdapter, caller: Caller, membershipId: string) {
    const membership = await adapter.getMembership(membershipId);
    if (!membership) return null;
    const ctx = await loadGroupAccess(adapter, membership.groupId, caller);
    return ctx && reaches(ctx.access, membership.rank.position) ? { membership, group: ctx.group } : null;
}

async function memberStep(adapter: GroupAdapter, caller: Actor, targetUserId: string, page: number): Promise<unknown[]> {
    const { all, allowed } = await removableMemberships(adapter, caller, targetUserId);

    if (all.length === 0)     return errorComponents(`<@${targetUserId}> has no characters in any ${adapter.noun} in this server.`);
    if (allowed.length === 0) return errorComponents(`You do not have permission to remove any of <@${targetUserId}>'s characters.`);
    if (allowed.length === 1) return confirmStep(adapter, caller, allowed[0].id);

    return buildPickList({
        header: `## Remove <@${targetUserId}>\n-# Choose which character to remove.`,
        items:  allowed.map(m => ({
            text:     `### ${m.characterName}\n-# **${m.rank.name}** in ${m.groupName}`,
            customId: `rm_mem:${adapter.kind}:${m.id}`,
            label:    'Remove',
            style:    4,
        })),
        page,
        pageId: p => `rm_page:${adapter.kind}:${targetUserId}:${p}`,
    });
}

async function confirmStep(adapter: GroupAdapter, caller: Actor, membershipId: string): Promise<unknown[]> {
    const ctx = await loadRemovable(adapter, caller, membershipId);
    if (!ctx) return errorComponents(NO_ACCESS);

    const { membership, group } = ctx;
    return [{
        type:       17,
        components: [
            { type: 10, content: `Are you sure you want to remove **${membership.characterName}** (owned by <@${membership.userId}>) from **${membership.rank.name}** in **${group.name}**?\n-# Their rank and ${adapter.noun} Discord roles will be removed. The character itself is not deleted.` },
            { type: 1, components: [
                { type: 2, style: 4, label: 'Remove', custom_id: `rm_ok:${adapter.kind}:${membershipId}` },
                { type: 2, style: 2, label: 'Cancel', custom_id: 'rm_cancel' },
            ] },
        ],
    }];
}

export async function executeRemove(adapter: GroupAdapter, interaction: ChatInputCommandInteraction): Promise<void> {
    const targetUser = interaction.options.getUser('user', true);
    await interaction.editReply({ flags: MessageFlags.IsComponentsV2, components: await memberStep(adapter, interaction, targetUser.id, 0) } as never);
}

async function show(interaction: ButtonInteraction, components: unknown[]): Promise<void> {
    await interaction.update({ flags: MessageFlags.IsComponentsV2, components } as never);
}

// customId: rm_page:<kind>:<targetUserId>:<page>
export async function handleRemovePage(interaction: ButtonInteraction): Promise<void> {
    const [, kind, targetUserId, pageStr] = interaction.customId.split(':');
    await show(interaction, await memberStep(adapterFor(kind), interaction, targetUserId, parseInt(pageStr, 10)));
}

// customId: rm_mem:<kind>:<membershipId>
export async function handleRemovePick(interaction: ButtonInteraction): Promise<void> {
    const [, kind, membershipId] = interaction.customId.split(':');
    await show(interaction, await confirmStep(adapterFor(kind), interaction, membershipId));
}

// customId: rm_ok:<kind>:<membershipId>
export async function handleRemoveConfirm(interaction: ButtonInteraction): Promise<void> {
    const [, kind, membershipId] = interaction.customId.split(':');
    const adapter = adapterFor(kind);

    const ctx = await loadRemovable(adapter, interaction, membershipId);
    if (!ctx) return show(interaction, errorComponents(NO_ACCESS));

    const { membership, group } = ctx;
    await adapter.deleteMemberships([membershipId]);

    // The owner may have other characters in this group — only drop Discord roles none of them still hold.
    await removeUnheldDiscordRoles(
        interaction.guild!, membership.userId,
        [membership.rank.discordRoleId, group.discordRoleId],
        `KARC: ${membership.characterName} removed from ${group.name}`,
    );

    await show(interaction, [{ type: 17, accent_color: colors.success, components: [{ type: 10, content:
        `**${membership.characterName}** (owned by <@${membership.userId}>) has been removed from **${membership.rank.name}** in **${group.name}**.` }] }]);
}

// customId: rm_cancel
export async function handleRemoveCancel(interaction: ButtonInteraction): Promise<void> {
    await show(interaction, [{ type: 17, components: [{ type: 10, content: 'Cancelled.' }] }]);
}
