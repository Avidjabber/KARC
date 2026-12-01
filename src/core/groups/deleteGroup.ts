import { ButtonInteraction, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { colors } from '../colors.js';
import { refreshBusinessDirectories } from '../businessDirectory.js';
import { buildPickList } from '../pagination.js';
import { isServerAdmin } from '../permissions.js';
import { adapterFor, Group, GroupAdapter } from './adapter.js';
import { Caller } from './access.js';

// /faction delete and /business delete — removes a group from KARC's database (its ranks, promotions, and
// memberships cascade); its Discord roles are left alone. Owners see their own groups, Administrators see every
// group in the server. Lists with one entry go straight to the confirmation. Ids: gd_<step>:<kind>:...

function errorComponents(content: string): unknown[] {
    return [{ type: 17, accent_color: colors.error, components: [{ type: 10, content }] }];
}

const plural = (adapter: GroupAdapter) => adapter.noun === 'business' ? 'businesses' : 'factions';

async function fetchDeletable(adapter: GroupAdapter, caller: Caller): Promise<Group[]> {
    const groups = await adapter.listGroups(caller.guildId!);
    return isServerAdmin(caller) ? groups : groups.filter(g => g.ownerId === caller.user.id);
}

/** The group, if it exists in this server and the caller may delete it (owner or Administrator). */
async function findDeletable(adapter: GroupAdapter, groupId: string, caller: Caller): Promise<Group | null> {
    const group = await adapter.getGroup(groupId);
    if (!group || group.guildId !== caller.guildId) return null;
    return group.ownerId === caller.user.id || isServerAdmin(caller) ? group : null;
}

function buildList(adapter: GroupAdapter, groups: Group[], page: number): unknown[] {
    return buildPickList({
        header: `## Delete a ${adapter.Noun}\n-# ${groups.length} ${groups.length === 1 ? adapter.noun : plural(adapter)} you can delete`,
        items:  groups.map(g => ({
            text:     `### ${g.name}\n-# ${g.codeName} · Owner: <@${g.ownerId}>`,
            customId: `gd_pick:${adapter.kind}:${g.id}`,
            label:    'Delete',
            style:    4,
        })),
        page,
        pageId: p => `gd_page:${adapter.kind}:${p}`,
    });
}

function buildConfirmation(adapter: GroupAdapter, group: Group): unknown[] {
    return [{
        type:       17,
        components: [
            { type: 10, content: `Are you sure you want to delete **${group.name}** (\`${group.codeName}\`), owned by <@${group.ownerId}>?\n-# This removes the ${adapter.noun} and all of its ranks, promotions, and ${adapter.memberNoun}s from KARC's database. The Discord roles themselves are not deleted.` },
            { type: 1, components: [
                { type: 2, style: 4, label: 'Delete', custom_id: `gd_ok:${adapter.kind}:${group.id}` },
                { type: 2, style: 2, label: 'Cancel', custom_id: 'gd_cancel' },
            ] },
        ],
    }];
}

const NOT_ALLOWED = (adapter: GroupAdapter) => errorComponents(`This ${adapter.noun} no longer exists, or you can no longer delete it.`);

export async function executeDeleteGroup(adapter: GroupAdapter, interaction: ChatInputCommandInteraction): Promise<void> {
    const groups = await fetchDeletable(adapter, interaction);
    const components = groups.length === 0
        ? errorComponents(`There are no ${plural(adapter)} you can delete in this server.`)
        : groups.length === 1
            ? buildConfirmation(adapter, groups[0])
            : buildList(adapter, groups, 0);
    await interaction.editReply({ flags: MessageFlags.IsComponentsV2, components } as never);
}

async function show(interaction: ButtonInteraction, components: unknown[]): Promise<void> {
    await interaction.update({ flags: MessageFlags.IsComponentsV2, components } as never);
}

// customId: gd_page:<kind>:<page>
export async function handleDeleteGroupPage(interaction: ButtonInteraction): Promise<void> {
    const [, kind, pageStr] = interaction.customId.split(':');
    const adapter = adapterFor(kind);
    const groups  = await fetchDeletable(adapter, interaction);
    await show(interaction, groups.length === 0 ? NOT_ALLOWED(adapter) : buildList(adapter, groups, parseInt(pageStr, 10)));
}

// customId: gd_pick:<kind>:<groupId>
export async function handleDeleteGroupPick(interaction: ButtonInteraction): Promise<void> {
    const [, kind, groupId] = interaction.customId.split(':');
    const adapter = adapterFor(kind);
    const group   = await findDeletable(adapter, groupId, interaction);
    await show(interaction, group ? buildConfirmation(adapter, group) : NOT_ALLOWED(adapter));
}

// customId: gd_ok:<kind>:<groupId>
export async function handleDeleteGroupConfirm(interaction: ButtonInteraction): Promise<void> {
    const [, kind, groupId] = interaction.customId.split(':');
    const adapter = adapterFor(kind);
    const group   = await findDeletable(adapter, groupId, interaction);
    if (!group) return show(interaction, NOT_ALLOWED(adapter));

    await adapter.deleteGroup(group.id);

    await show(interaction, [{ type: 17, accent_color: colors.success, components: [{ type: 10, content:
        `**${group.name}** (\`${group.codeName}\`) has been deleted from KARC's database. Its Discord roles were left untouched.` }] }]);

    // A deleted business disappears from every business directory in the server (best-effort, after replying)
    if (adapter.kind === 'business') void refreshBusinessDirectories(interaction.client, interaction.guildId!);
}

// customId: gd_cancel
export async function handleDeleteGroupCancel(interaction: ButtonInteraction): Promise<void> {
    await show(interaction, [{ type: 17, components: [{ type: 10, content: 'Cancelled.' }] }]);
}
