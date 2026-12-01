import { ButtonInteraction, ChatInputCommandInteraction, MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { colors } from '../colors.js';
import { validateDisplayName, FILTER_MESSAGES } from '../contentFilter.js';
import { extractField } from '../modalUtils.js';
import { buildPickList } from '../pagination.js';
import { adapterFor, Group, GroupAdapter, Rank, RankWithLinks } from './adapter.js';
import { Caller, listAccessibleGroups, loadGroupAccess } from './access.js';
import { findOrCreateRole } from './discord.js';

// The ranks panel — /faction ranks and /business ranks. Lists a group's ranks; each opens a rank page with
// its details, permission toggles, promotions editor, and delete. Defining ranks needs full access (see
// access.ts). Custom ids carry the group kind as their first field: rk_<action>:<kind>:...

function errorComponents(content: string): unknown[] {
    return [{ type: 17, accent_color: colors.error, components: [{ type: 10, content }] }];
}

const NO_ACCESS = 'This no longer exists, or you can no longer manage its ranks.';

function rankTitle(r: { name: string; subName: string | null; position: number }): string {
    return `${r.position} — ${r.name}${r.subName ? ` - *${r.subName}*` : ''}`;
}

// ── Group picker ───────────────────────────────────────────────────────────────

function buildGroupPicker(adapter: GroupAdapter, groups: Group[], page: number): unknown[] {
    return buildPickList({
        header: `## Manage Ranks\n-# Choose a ${adapter.noun}.`,
        items:  groups.map(g => ({ text: `**${g.name}**\n-# ${g.codeName}`, customId: `rk_grp:${adapter.kind}:${g.id}` })),
        page,
        pageId: p => `rk_grppage:${adapter.kind}:${p}`,
    });
}

// ── Ranks list ─────────────────────────────────────────────────────────────────

async function buildRanksPanel(adapter: GroupAdapter, group: Group, page: number): Promise<unknown[]> {
    const ranks = await adapter.listRanks(group.id);
    const names = new Map(ranks.map(r => [r.id, r.name]));

    return [
        ...buildPickList({
            header:    `## ${group.name} — Ranks\n-# ${ranks.length} rank(s) · Owner: <@${group.ownerId}>`,
            items:     ranks.map(r => {
                const promotes = r.leadsTo.length > 0 ? `→ ${r.leadsTo.map(id => names.get(id)).join(', ')}` : 'No promotions';
                const flags    = [r.canManageGroup && adapter.manageLabel, r.canManageMembers && adapter.membersLabel].filter(Boolean);
                const count    = `${r.memberIds.length} ${r.memberIds.length === 1 ? adapter.memberNoun : `${adapter.memberNoun}s`}`;
                return {
                    text:     `### ${rankTitle(r)}\n-# ${[promotes, ...flags, count].join(' · ')}`,
                    customId: `rk_open:${adapter.kind}:${r.id}`,
                    label:    'Open',
                };
            }),
            page,
            pageId:    p => `rk_page:${adapter.kind}:${group.id}:${p}`,
            emptyText: '*No ranks yet — press **Add Rank** to create one.*',
        }),
        { type: 1, components: [
            { type: 2, style: 3, label: 'Add Rank', custom_id: `rk_add:${adapter.kind}:${group.id}` },
            { type: 2, style: 2, label: 'Done',     custom_id: 'rk_done' },
        ] },
    ];
}

// ── Rank page ──────────────────────────────────────────────────────────────────

function buildRankPage(adapter: GroupAdapter, group: Group, rank: RankWithLinks, ranks: RankWithLinks[]): unknown[] {
    const names    = new Map(ranks.map(r => [r.id, r.name]));
    const list     = (ids: string[]) => ids.length > 0 ? ids.map(id => `**${names.get(id)}**`).join(', ') : '*none*';
    const count    = rank.memberIds.length;
    const toggle   = (label: string, on: boolean, flag: string) => ({
        type: 2, style: on ? 3 : 2, label: `${label}: ${on ? 'Yes' : 'No'}`, custom_id: `rk_tog:${adapter.kind}:${rank.id}:${flag}`,
    });

    return [{
        type:       17,
        components: [
            { type: 10, content: `## ${rankTitle(rank)}\n-# ${group.name} · ${count} ${count === 1 ? adapter.memberNoun : `${adapter.memberNoun}s`} · Discord role: ${rank.discordRoleId ? `<@&${rank.discordRoleId}>` : '*none*'}` },
            { type: 14, divider: true },
            { type: 10, content: `**Promotes to:** ${list(rank.leadsTo)}\n**Promoted from:** ${list(rank.reachedFrom)}` },
            { type: 10, content: `-# **${adapter.manageLabel}** — full control of ranks, promotions, and every ${adapter.memberNoun}.\n-# **${adapter.membersLabel}** — assign, promote, demote, and remove below their own rank.` },
            { type: 1, components: [
                toggle(adapter.manageLabel,  rank.canManageGroup,   'g'),
                toggle(adapter.membersLabel, rank.canManageMembers, 'm'),
            ] },
            { type: 1, components: [
                { type: 2, style: 2, label: 'Edit Details', custom_id: `rk_edit:${adapter.kind}:${rank.id}` },
                { type: 2, style: 1, label: 'Promotions',   custom_id: `rk_prog:${adapter.kind}:${rank.id}:0` },
                { type: 2, style: 4, label: 'Delete Rank',  custom_id: `rk_del:${adapter.kind}:${rank.id}` },
            ] },
        ],
    }, {
        type: 1, components: [{ type: 2, style: 2, label: 'Back', custom_id: `rk_page:${adapter.kind}:${group.id}:0` }],
    }];
}

// ── Promotions editor ──────────────────────────────────────────────────────────

function buildPromotionsPage(adapter: GroupAdapter, rank: RankWithLinks, ranks: RankWithLinks[], page: number): unknown[] {
    const others = ranks.filter(r => r.id !== rank.id);
    return [
        ...buildPickList({
            header:    `## ${rank.name} — Promotions\n-# Choose which ranks **${rank.name}** can be promoted to. Demotion follows the same links in reverse.`,
            items:     others.map(r => {
                const linked = rank.leadsTo.includes(r.id);
                return {
                    text:     linked ? `### ${rankTitle(r)}\n-# ✓ ${rank.name} promotes here` : `### ${rankTitle(r)}`,
                    customId: `rk_progset:${adapter.kind}:${rank.id}:${r.id}:${linked ? 0 : 1}:${page}`,
                    label:    linked ? 'Remove' : 'Add',
                    style:    linked ? 4 : 3,
                };
            }),
            page,
            pageId:    p => `rk_prog:${adapter.kind}:${rank.id}:${p}`,
            emptyText: '*There are no other ranks to promote into yet.*',
        }),
        { type: 1, components: [{ type: 2, style: 2, label: 'Back', custom_id: `rk_open:${adapter.kind}:${rank.id}` }] },
    ];
}

// ── Add / edit modal ───────────────────────────────────────────────────────────

function buildRankModal(customId: string, title: string, current?: Rank): object {
    return {
        title,
        custom_id:  customId,
        components: [
            { type: 18, label: 'Rank Name', component: { type: 4, custom_id: 'name', style: 1, max_length: 100, required: true, placeholder: 'Moon Bishop', value: current?.name } },
            { type: 18, label: 'Rank', description: 'A whole number from 1 to 1000 — higher means more senior', component: { type: 4, custom_id: 'position', style: 1, max_length: 4, required: true, placeholder: '10', value: current ? String(current.position) : undefined } },
            { type: 18, label: 'Subname (optional)', description: 'A secondary label shown alongside the name', component: { type: 4, custom_id: 'sub_name', style: 1, max_length: 100, required: false, placeholder: 'e.g. Warrior', value: current?.subName ?? undefined } },
            { type: 18, label: 'Color (optional)', description: 'Hex color for the Discord role, e.g. #7289da', component: { type: 4, custom_id: 'color', style: 1, max_length: 7, required: false, placeholder: '#7289da', value: current?.color ?? undefined } },
        ],
    };
}

type RankFields = { name: string; position: number; subName: string | null; color: string | null };

/** Validates the modal's fields — the parsed values, or an error message. */
function parseRankFields(interaction: ModalSubmitInteraction): RankFields | string {
    const nameResult = validateDisplayName(extractField(interaction, 'name'));
    if (!nameResult.valid) return `**Rank Name** ${FILTER_MESSAGES[nameResult.reason]}`;

    const rawSubName = extractField(interaction, 'sub_name').trim();
    let subName: string | null = null;
    if (rawSubName) {
        const subResult = validateDisplayName(rawSubName);
        if (!subResult.valid) return `**Subname** ${FILTER_MESSAGES[subResult.reason]}`;
        subName = subResult.value;
    }

    const rawPosition = extractField(interaction, 'position').trim();
    const position    = /^\d+$/.test(rawPosition) ? parseInt(rawPosition, 10) : NaN;
    if (!(position >= 1 && position <= 1000)) return '**Rank** must be a whole number between 1 and 1000.';

    const rawColor = extractField(interaction, 'color').trim();
    if (rawColor && !/^#[0-9a-fA-F]{6}$/.test(rawColor)) return '**Color** must be a hex code like `#7289da`, or left blank.';

    return { name: nameResult.value, position, subName, color: rawColor ? rawColor.toLowerCase() : null };
}

// ── Shared loading ─────────────────────────────────────────────────────────────

/** The rank, its group, and every rank in that group — null unless the caller has full access. */
async function loadRank(adapter: GroupAdapter, rankId: string, caller: Caller): Promise<{ group: Group; rank: RankWithLinks; ranks: RankWithLinks[] } | null> {
    const rank = await adapter.getRank(rankId);
    if (!rank) return null;
    const ctx = await loadGroupAccess(adapter, rank.groupId, caller, true);
    if (!ctx) return null;
    const ranks = await adapter.listRanks(ctx.group.id);
    const full  = ranks.find(r => r.id === rankId);
    return full ? { group: ctx.group, rank: full, ranks } : null;
}

async function show(interaction: ButtonInteraction | ModalSubmitInteraction, components: unknown[]): Promise<void> {
    if (interaction.isModalSubmit() && !interaction.isFromMessage()) {
        await interaction.reply({ flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2, components } as never);
        return;
    }
    await (interaction as ButtonInteraction).update({ flags: MessageFlags.IsComponentsV2, components } as never);
}

async function replyError(interaction: ButtonInteraction | ModalSubmitInteraction, content: string): Promise<void> {
    await interaction.reply({ flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2, components: errorComponents(content) } as never);
}

// ── Entry point ────────────────────────────────────────────────────────────────

export async function executeRanks(adapter: GroupAdapter, interaction: ChatInputCommandInteraction): Promise<void> {
    const groups = await listAccessibleGroups(adapter, interaction, true);

    const components = groups.length === 0
        ? errorComponents(`You do not own or manage any ${adapter.noun === 'business' ? 'businesses' : 'factions'} in this server.`)
        : groups.length === 1
            ? await buildRanksPanel(adapter, groups[0], 0)
            : buildGroupPicker(adapter, groups, 0);

    await interaction.editReply({ flags: MessageFlags.IsComponentsV2, components } as never);
}

// ── Handlers ───────────────────────────────────────────────────────────────────

// customId: rk_grppage:<kind>:<page>
export async function handleRanksGroupPage(interaction: ButtonInteraction): Promise<void> {
    const [, kind, pageStr] = interaction.customId.split(':');
    const adapter = adapterFor(kind);
    const groups  = await listAccessibleGroups(adapter, interaction, true);
    await show(interaction, groups.length === 0 ? errorComponents(NO_ACCESS) : buildGroupPicker(adapter, groups, parseInt(pageStr, 10)));
}

// customId: rk_grp:<kind>:<groupId>   and   rk_page:<kind>:<groupId>:<page>
export async function handleRanksPanel(interaction: ButtonInteraction): Promise<void> {
    const [, kind, groupId, pageStr] = interaction.customId.split(':');
    const adapter = adapterFor(kind);
    const ctx     = await loadGroupAccess(adapter, groupId, interaction, true);
    await show(interaction, ctx ? await buildRanksPanel(adapter, ctx.group, parseInt(pageStr ?? '0', 10)) : errorComponents(NO_ACCESS));
}

// customId: rk_done
export async function handleRanksDone(interaction: ButtonInteraction): Promise<void> {
    await show(interaction, [{ type: 17, components: [{ type: 10, content: '-# Rank editor closed.' }] }]);
}

// customId: rk_open:<kind>:<rankId>
export async function handleRankOpen(interaction: ButtonInteraction): Promise<void> {
    const [, kind, rankId] = interaction.customId.split(':');
    const adapter = adapterFor(kind);
    const ctx     = await loadRank(adapter, rankId, interaction);
    await show(interaction, ctx ? buildRankPage(adapter, ctx.group, ctx.rank, ctx.ranks) : errorComponents(NO_ACCESS));
}

// customId: rk_tog:<kind>:<rankId>:<g|m>
export async function handleRankToggle(interaction: ButtonInteraction): Promise<void> {
    const [, kind, rankId, flag] = interaction.customId.split(':');
    const adapter = adapterFor(kind);
    const ctx     = await loadRank(adapter, rankId, interaction);
    if (!ctx) return show(interaction, errorComponents(NO_ACCESS));

    await adapter.updateRank(rankId, flag === 'g' ? { canManageGroup: !ctx.rank.canManageGroup } : { canManageMembers: !ctx.rank.canManageMembers });

    const updated = await loadRank(adapter, rankId, interaction);
    await show(interaction, updated ? buildRankPage(adapter, updated.group, updated.rank, updated.ranks) : errorComponents(NO_ACCESS));
}

// customId: rk_prog:<kind>:<rankId>:<page>
export async function handleRankPromotions(interaction: ButtonInteraction): Promise<void> {
    const [, kind, rankId, pageStr] = interaction.customId.split(':');
    const adapter = adapterFor(kind);
    const ctx     = await loadRank(adapter, rankId, interaction);
    await show(interaction, ctx ? buildPromotionsPage(adapter, ctx.rank, ctx.ranks, parseInt(pageStr, 10)) : errorComponents(NO_ACCESS));
}

// customId: rk_progset:<kind>:<fromRankId>:<toRankId>:<1 link | 0 unlink>:<page>
export async function handleRankPromotionSet(interaction: ButtonInteraction): Promise<void> {
    const [, kind, fromId, toId, linkStr, pageStr] = interaction.customId.split(':');
    const adapter = adapterFor(kind);
    const ctx     = await loadRank(adapter, fromId, interaction);
    if (!ctx || !ctx.ranks.some(r => r.id === toId)) return show(interaction, errorComponents(NO_ACCESS));

    await adapter.setProgression(fromId, toId, linkStr === '1');

    const updated = await loadRank(adapter, fromId, interaction);
    await show(interaction, updated ? buildPromotionsPage(adapter, updated.rank, updated.ranks, parseInt(pageStr, 10)) : errorComponents(NO_ACCESS));
}

// customId: rk_add:<kind>:<groupId>
export async function handleRankAdd(interaction: ButtonInteraction): Promise<void> {
    const [, kind, groupId] = interaction.customId.split(':');
    const adapter = adapterFor(kind);
    if (!(await loadGroupAccess(adapter, groupId, interaction, true))) return replyError(interaction, NO_ACCESS);
    await interaction.showModal(buildRankModal(`rk_addm:${kind}:${groupId}`, 'Add Rank') as never);
}

// customId: rk_addm:<kind>:<groupId>
export async function handleRankAddModal(interaction: ModalSubmitInteraction): Promise<void> {
    const [, kind, groupId] = interaction.customId.split(':');
    const adapter = adapterFor(kind);

    const ctx = await loadGroupAccess(adapter, groupId, interaction, true);
    if (!ctx) return replyError(interaction, NO_ACCESS);

    const fields = parseRankFields(interaction);
    if (typeof fields === 'string') return replyError(interaction, fields);

    const existing = await adapter.listRanks(groupId);
    if (existing.some(r => r.name.toLowerCase() === fields.name.toLowerCase())) {
        return replyError(interaction, `A rank named **${fields.name}** already exists in **${ctx.group.name}**.`);
    }

    let role: { id: string; linked: boolean };
    try {
        role = await findOrCreateRole(interaction.guild!, fields.name, fields.color, `KARC: rank created in ${adapter.noun} "${ctx.group.name}"`);
    } catch (err) {
        console.error('[handleRankAddModal] Discord role error:', err);
        return replyError(interaction, 'Failed to set up the Discord role. Make sure the bot has Manage Roles permission.');
    }

    let rank: Rank;
    try {
        rank = await adapter.createRank({ groupId, ...fields, discordRoleId: role.id, canManageGroup: false, canManageMembers: false });
    } catch (err) {
        if (!role.linked) await interaction.guild!.roles.delete(role.id, 'KARC: rolling back after DB error').catch(() => null);
        const duplicate = (err as { code?: string }).code === 'P2002';
        if (!duplicate) console.error('[handleRankAddModal]', err);
        return replyError(interaction, duplicate ? `A rank named **${fields.name}** already exists in **${ctx.group.name}**.` : 'Something went wrong saving the rank. Please try again.');
    }

    const loaded = await loadRank(adapter, rank.id, interaction);
    await show(interaction, loaded ? buildRankPage(adapter, loaded.group, loaded.rank, loaded.ranks) : errorComponents(NO_ACCESS));
}

// customId: rk_edit:<kind>:<rankId>
export async function handleRankEdit(interaction: ButtonInteraction): Promise<void> {
    const [, kind, rankId] = interaction.customId.split(':');
    const adapter = adapterFor(kind);
    const ctx     = await loadRank(adapter, rankId, interaction);
    if (!ctx) return replyError(interaction, NO_ACCESS);
    await interaction.showModal(buildRankModal(`rk_editm:${kind}:${rankId}`, 'Edit Rank', ctx.rank) as never);
}

// customId: rk_editm:<kind>:<rankId>
export async function handleRankEditModal(interaction: ModalSubmitInteraction): Promise<void> {
    const [, kind, rankId] = interaction.customId.split(':');
    const adapter = adapterFor(kind);

    // Re-checked on submit — permissions may have changed while the modal was open
    const ctx = await loadRank(adapter, rankId, interaction);
    if (!ctx) return replyError(interaction, NO_ACCESS);

    const fields = parseRankFields(interaction);
    if (typeof fields === 'string') return replyError(interaction, fields);

    if (ctx.ranks.some(r => r.id !== rankId && r.name.toLowerCase() === fields.name.toLowerCase())) {
        return replyError(interaction, `A rank named **${fields.name}** already exists in **${ctx.group.name}**.`);
    }

    // Keep the Discord role in step — rename/recolor it, or recreate it if it was deleted on Discord.
    let discordRoleId = ctx.rank.discordRoleId;
    try {
        const existing = discordRoleId ? await interaction.guild!.roles.fetch(discordRoleId).catch(() => null) : null;
        if (existing) {
            await existing.edit({ name: fields.name, color: (fields.color ?? 'Default') as never, reason: `KARC: rank updated in ${adapter.noun} "${ctx.group.name}"` });
        } else {
            discordRoleId = (await findOrCreateRole(interaction.guild!, fields.name, fields.color, `KARC: rank role recreated in ${adapter.noun} "${ctx.group.name}"`)).id;
        }
    } catch (err) {
        console.error('[handleRankEditModal] Discord role update failed:', err);
        return replyError(interaction, 'Failed to update the Discord role. Make sure the bot has Manage Roles permission and its role sits above this one.');
    }

    try {
        await adapter.updateRank(rankId, { ...fields, discordRoleId });
    } catch (err) {
        const duplicate = (err as { code?: string }).code === 'P2002';
        if (!duplicate) console.error('[handleRankEditModal]', err);
        return replyError(interaction, duplicate ? `A rank named **${fields.name}** already exists in **${ctx.group.name}**.` : 'Something went wrong saving the rank. Please try again.');
    }

    const updated = await loadRank(adapter, rankId, interaction);
    await show(interaction, updated ? buildRankPage(adapter, updated.group, updated.rank, updated.ranks) : errorComponents(NO_ACCESS));
}

// customId: rk_del:<kind>:<rankId>
export async function handleRankDelete(interaction: ButtonInteraction): Promise<void> {
    const [, kind, rankId] = interaction.customId.split(':');
    const adapter = adapterFor(kind);
    const ctx     = await loadRank(adapter, rankId, interaction);
    if (!ctx) return show(interaction, errorComponents(NO_ACCESS));

    const count = ctx.rank.memberIds.length;
    await show(interaction, [{
        type:       17,
        components: [
            { type: 10, content: `Are you sure you want to delete **${ctx.rank.name}** from **${ctx.group.name}**?\n-# ${count > 0 ? `Its ${count} ${count === 1 ? adapter.memberNoun : `${adapter.memberNoun}s`} will lose this rank, and ` : ''}its Discord role will be deleted. Its promotions are removed too.` },
            { type: 1, components: [
                { type: 2, style: 4, label: 'Delete', custom_id: `rk_delok:${kind}:${rankId}` },
                { type: 2, style: 2, label: 'Cancel', custom_id: `rk_open:${kind}:${rankId}` },
            ] },
        ],
    }]);
}

// customId: rk_delok:<kind>:<rankId>
export async function handleRankDeleteConfirm(interaction: ButtonInteraction): Promise<void> {
    const [, kind, rankId] = interaction.customId.split(':');
    const adapter = adapterFor(kind);
    const ctx     = await loadRank(adapter, rankId, interaction);
    if (!ctx) return show(interaction, errorComponents(NO_ACCESS));

    // Deleting the Discord role strips it from every holder; the DB cascade removes memberships and progressions.
    if (ctx.rank.discordRoleId) {
        await interaction.guild!.roles
            .delete(ctx.rank.discordRoleId, `KARC: rank deleted from ${adapter.noun} "${ctx.group.name}"`)
            .catch(err => console.error('[handleRankDeleteConfirm] Discord role delete failed:', err));
    }
    await adapter.deleteRank(rankId);

    await show(interaction, await buildRanksPanel(adapter, ctx.group, 0));
}
