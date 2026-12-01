import { AttachmentBuilder, ButtonInteraction, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { colors } from '../colors.js';
import { buildPagedPanel, buildPickList } from '../pagination.js';
import { buildRoleGraphBuffer, DEFAULT_GRAPH_THEME, GraphRole, isGraphTheme } from '../roleGraph.js';
import { adapterFor, Group, GroupAdapter } from './adapter.js';
import { PublicView, replacePublicPost, updateButtonId } from './publicPosts.js';

// Public views — /faction|business viewranks (rank chart image) and viewmembers (characters by rank).
// Running the command opens an ephemeral paged picker; each Post sends that group's view publicly to the
// channel, replacing its previous post of the same view there. Posts carry Update buttons that redraw them
// in place. Ids: pv_<step>:<kind>:...

function errorComponents(content: string): unknown[] {
    return [{ type: 17, accent_color: colors.error, components: [{ type: 10, content }] }];
}

const PICK_HEADER: Record<PublicView, (adapter: GroupAdapter) => string> = {
    ranks:   a => `## Post a Rank Chart\n-# Choose a ${a.noun} to post in this channel. Posting it again replaces its previous chart here.`,
    members: a => `## Post a ${a.memberNoun === 'employee' ? 'Staff' : 'Member'} List\n-# Choose a ${a.noun} to post in this channel. Posting it again replaces its previous list here.`,
};

function buildPicker(adapter: GroupAdapter, view: PublicView, groups: Group[], page: number): unknown[] {
    return buildPickList({
        header: PICK_HEADER[view](adapter),
        items:  groups.map(g => ({ text: `**${g.name}**\n-# ${g.codeName}`, customId: `pv_post:${adapter.kind}:${view}:${g.id}`, label: 'Post' })),
        page,
        pageId: p => `pv_page:${adapter.kind}:${view}:${p}`,
    });
}

// ── Rank chart ─────────────────────────────────────────────────────────────────

async function renderRankChart(adapter: GroupAdapter, group: Group): Promise<{ files: AttachmentBuilder[]; components: unknown[] }> {
    const ranks   = await adapter.listRanks(group.id);
    const members = await adapter.listGroupMembers(group.id);

    const graphRanks: GraphRole[] = [...ranks].sort((a, b) => a.position - b.position).map(r => ({
        id:               r.id,
        name:             r.name,
        position:         r.position,
        subName:          r.subName,
        color:            r.color,
        progressionsFrom: r.leadsTo.map(toRoleId => ({ toRoleId })),
        members:          members.filter(m => m.rankId === r.id).map(m => ({ character: { name: m.characterName } })),
    }));

    const theme = isGraphTheme(group.backgroundTheme) ? group.backgroundTheme : DEFAULT_GRAPH_THEME;
    return {
        files:      [new AttachmentBuilder(buildRoleGraphBuffer(graphRanks, group.name, theme), { name: 'ranks.png' })],
        components: [{
            type:       17,
            components: [
                { type: 10, content: `## ${group.name}` },
                { type: 10, content: `-# Owner: <@${group.ownerId}>` },
                { type: 14, divider: true },
                { type: 12, items: [{ media: { url: 'attachment://ranks.png' } }] },
                { type: 1, components: [{ type: 2, style: 1, label: 'Update', custom_id: updateButtonId(adapter.kind, 'ranks', group.id) }] },
            ],
        }],
    };
}

// ── Member list ────────────────────────────────────────────────────────────────

// Discord caps a single Text Display's content at 4000 chars — stay well under that.
const MAX_CHARS_PER_PAGE = 3500;
// Discord caps a message at 40 components. Fixed overhead is 11 (container, 3 header texts, divider,
// page indicator, nav row + 2 buttons, Update row + button), leaving 29 for rank blocks.
const MAX_BLOCKS_PER_PAGE = 29;

type RankBlock = { header: string; contHeader: string; lines: string[] };

// A rank's name is its own text block, its holders another. If a rank's holders would push a page past the
// character budget, the list is cut at the last line that fits and continues under a "(cont.)" header.
function paginateRanks(ranks: RankBlock[]): string[][] {
    const pages: string[][] = [];
    let current: string[] = [];
    let currentChars = 0;

    const flushPage    = () => { pages.push(current); current = []; currentChars = 0; };
    const addComponent = (text: string) => { current.push(text); currentChars += text.length + 1; };

    for (const rank of ranks) {
        // A rank puts at most 2 blocks (header + one chunk of holders) on a page before continuing on the next.
        const outOfChars  = currentChars + rank.header.length + 1 > MAX_CHARS_PER_PAGE;
        const outOfBlocks = current.length + 2 > MAX_BLOCKS_PER_PAGE;
        if (current.length > 0 && (outOfChars || outOfBlocks)) flushPage();
        addComponent(rank.header);

        let lineIdx = 0;
        while (lineIdx < rank.lines.length) {
            const remaining = MAX_CHARS_PER_PAGE - currentChars;

            const chunk: string[] = [];
            let chunkChars = 0;
            while (lineIdx < rank.lines.length && chunkChars + rank.lines[lineIdx].length + 1 <= remaining) {
                chunkChars += rank.lines[lineIdx].length + 1;
                chunk.push(rank.lines[lineIdx++]);
            }

            if (chunk.length === 0) {
                // Nothing fits in what's left of this page — continue on a fresh one under "(cont.)". A single
                // line too long even for an empty page is included anyway rather than looping forever.
                flushPage();
                addComponent(rank.contHeader);
                if (rank.lines[lineIdx].length + 1 > MAX_CHARS_PER_PAGE - currentChars) addComponent(rank.lines[lineIdx++]);
                continue;
            }

            addComponent(chunk.join('\n'));
            if (lineIdx < rank.lines.length) {
                flushPage();
                addComponent(rank.contHeader);
            }
        }
    }

    flushPage();
    const nonEmpty = pages.filter(p => p.length > 0);
    return nonEmpty.length > 0 ? nonEmpty : [[]];
}

async function renderMemberList(adapter: GroupAdapter, group: Group, page: number): Promise<unknown[]> {
    const ranks   = await adapter.listRanks(group.id);
    const members = await adapter.listGroupMembers(group.id);

    const blocks: RankBlock[] = ranks.map(r => {
        const holders = members.filter(m => m.rankId === r.id).sort((a, b) => a.characterName.localeCompare(b.characterName));
        const title   = `${r.position} - **${r.name}**${r.subName ? ` - *${r.subName}*` : ''}`;
        return {
            header:     title,
            contHeader: `${title} (cont.)`,
            lines:      holders.length > 0 ? holders.map(m => `• ${m.characterName} — <@${m.userId}>`) : ['*(empty)*'],
        };
    });

    const pages    = paginateRanks(blocks);
    const safePage = Math.min(Math.max(Number.isFinite(page) ? page : 0, 0), pages.length - 1);

    const inner: unknown[] = [
        { type: 10, content: `## ${group.name}` },
        { type: 10, content: `-# Owner: <@${group.ownerId}>` },
        { type: 10, content: `**Total characters:** ${members.length}` },
        { type: 14, divider: true },
        ...(pages[safePage].length === 0
            ? [{ type: 10, content: '*No ranks defined.*' }]
            : pages[safePage].map(block => ({ type: 10, content: block }))),
    ];

    return [
        ...buildPagedPanel(inner, safePage, pages.length, p => `pv_mpage:${adapter.kind}:${group.id}:${p}`),
        { type: 1, components: [{ type: 2, style: 1, label: 'Update', custom_id: updateButtonId(adapter.kind, 'members', group.id) }] },
    ];
}

// ── Entry point and handlers ───────────────────────────────────────────────────

async function loadGroup(adapter: GroupAdapter, groupId: string, guildId: string | null): Promise<Group | null> {
    const group = await adapter.getGroup(groupId);
    return group && group.guildId === guildId ? group : null;
}

/** Always opens the (ephemeral) picker, even for a single group — picking one posts its view publicly. */
export async function executePublicView(adapter: GroupAdapter, interaction: ChatInputCommandInteraction, view: PublicView): Promise<void> {
    const groups = await adapter.listGroups(interaction.guildId!);
    await interaction.editReply({
        flags:      MessageFlags.IsComponentsV2,
        components: groups.length === 0
            ? errorComponents(`No ${adapter.noun === 'business' ? 'businesses' : 'factions'} exist in this server.`)
            : buildPicker(adapter, view, groups, 0),
    } as never);
}

// customId: pv_page:<kind>:<view>:<page>
export async function handlePublicViewPage(interaction: ButtonInteraction): Promise<void> {
    const [, kind, view, pageStr] = interaction.customId.split(':');
    const adapter = adapterFor(kind);
    const groups  = await adapter.listGroups(interaction.guildId!);
    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: groups.length === 0 ? errorComponents(`No ${adapter.noun} exists anymore.`) : buildPicker(adapter, view as PublicView, groups, parseInt(pageStr, 10)),
    } as never);
}

// customId: pv_post:<kind>:<view>:<groupId>
export async function handlePublicViewPost(interaction: ButtonInteraction): Promise<void> {
    const [, kind, view, groupId] = interaction.customId.split(':');
    const adapter = adapterFor(kind);

    // The picker stays up (ephemeral) so more groups can be posted; the view goes out as a public follow-up.
    await interaction.deferUpdate();

    const group = await loadGroup(adapter, groupId, interaction.guildId);
    if (!group) {
        await interaction.followUp({ flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2, components: errorComponents(`This ${adapter.noun} no longer exists.`) } as never);
        return;
    }

    const payload = view === 'ranks'
        ? { flags: MessageFlags.IsComponentsV2, ...(await renderRankChart(adapter, group)) }
        : { flags: MessageFlags.IsComponentsV2, components: await renderMemberList(adapter, group, 0) };

    const posted = await interaction.followUp(payload as never);
    await replacePublicPost(interaction.client, adapter.kind, view as PublicView, posted.channelId, group.id, posted.id);
}

// customId: pv_upd:<kind>:<view>:<groupId>
export async function handlePublicViewUpdate(interaction: ButtonInteraction): Promise<void> {
    const [, kind, view, groupId] = interaction.customId.split(':');
    const adapter = adapterFor(kind);

    await interaction.deferUpdate();

    const group = await loadGroup(adapter, groupId, interaction.guildId);
    if (!group) {
        await interaction.followUp({ flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2, components: errorComponents(`This ${adapter.noun} no longer exists.`) } as never);
        return;
    }

    const payload = view === 'ranks'
        ? { flags: MessageFlags.IsComponentsV2, ...(await renderRankChart(adapter, group)) }
        : { flags: MessageFlags.IsComponentsV2, components: await renderMemberList(adapter, group, 0) };
    await interaction.editReply(payload as never);
}

// customId: pv_mpage:<kind>:<groupId>:<page>
export async function handlePublicViewMemberPage(interaction: ButtonInteraction): Promise<void> {
    const [, kind, groupId, pageStr] = interaction.customId.split(':');
    const adapter = adapterFor(kind);

    const group = await loadGroup(adapter, groupId, interaction.guildId);
    if (!group) {
        await interaction.reply({ flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2, components: errorComponents(`This ${adapter.noun} no longer exists.`) } as never);
        return;
    }

    await interaction.update({ flags: MessageFlags.IsComponentsV2, components: await renderMemberList(adapter, group, parseInt(pageStr, 10)) } as never);
}
