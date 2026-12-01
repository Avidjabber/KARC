import { ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { buildPagedPanel } from '../../../core/pagination.js';
import { buildFactionPickerComponents } from './factionPicker.js';
import { db } from '../../../db/index.js';

export function fetchFactionWithMembers(factionId: string) {
    return db.faction.findUnique({
        where:   { id: factionId },
        include: {
            roles: {
                include: { members: { select: { userId: true, character: { select: { name: true } } } } },
                orderBy: { position: 'asc' },
            },
        },
    });
}

// Discord caps a single Text Display's content at 4000 chars — stay well under that.
const MAX_CHARS_PER_PAGE = 3500;
// Discord caps a message at 40 components. Fixed overhead is 11 (container, 3 header texts, divider,
// page indicator, nav row + 2 buttons, Update row + button), leaving 29 for role blocks.
const MAX_BLOCKS_PER_PAGE = 29;

export type FactionWithMemberRoles = {
    id:       string;
    codeName: string;
    name:     string;
    ownerId:  string;
    roles: Array<{
        id:       string;
        name:     string;
        position: number;
        subName:  string | null;
        members:  Array<{ userId: string; character: { name: string } }>;
    }>;
};

type RoleData = { header: string; contHeader: string; lines: string[] };

function buildRoleData(faction: FactionWithMemberRoles): RoleData[] {
    const sortedRoles = [...faction.roles].sort((a, b) => b.position - a.position);
    return sortedRoles.map(role => {
        const members = [...role.members].sort((a, b) => a.character.name.localeCompare(b.character.name));
        const lines = members.length > 0
            ? members.map(m => `• ${m.character.name} — <@${m.userId}>`)
            : ['*(empty)*'];
        const subNamePart = role.subName ? ` - *${role.subName}*` : '';
        return {
            header:     `${role.position} - **${role.name}**${subNamePart}`,
            contHeader: `${role.position} - **${role.name}**${subNamePart} (cont.)`,
            lines,
        };
    });
}

// Role name is its own component; the member list is a separate component. If a role's
// member list would push a page past the character budget, it's cut at the last member
// line that still fits, and continues under a repeated "(cont.)" header on the next page.
function paginateRoles(roles: RoleData[]): string[][] {
    const pages: string[][] = [];
    let current: string[] = [];
    let currentChars = 0;

    const flushPage = () => { pages.push(current); current = []; currentChars = 0; };
    const addComponent = (text: string) => { current.push(text); currentChars += text.length + 1; };

    for (const role of roles) {
        // A role puts at most 2 blocks (header + one member chunk) on a page before continuing on the next.
        const outOfChars  = currentChars + role.header.length + 1 > MAX_CHARS_PER_PAGE;
        const outOfBlocks = current.length + 2 > MAX_BLOCKS_PER_PAGE;
        if (current.length > 0 && (outOfChars || outOfBlocks)) flushPage();
        addComponent(role.header);

        let lineIdx = 0;
        while (lineIdx < role.lines.length) {
            const remaining = MAX_CHARS_PER_PAGE - currentChars;

            const chunkLines: string[] = [];
            let chunkChars = 0;
            while (lineIdx < role.lines.length) {
                const line  = role.lines[lineIdx];
                const added = line.length + 1;
                if (chunkChars + added > remaining) break;
                chunkLines.push(line);
                chunkChars += added;
                lineIdx++;
            }

            if (chunkLines.length === 0) {
                // Nothing fits in what's left of the current page — cut off here and
                // continue on a fresh one, repeating the role header as "(cont.)".
                flushPage();
                addComponent(role.contHeader);
                // If a single line still doesn't fit on a completely empty page, include it
                // anyway rather than looping forever — only happens for a pathologically long line.
                const line = role.lines[lineIdx];
                if (line.length + 1 > MAX_CHARS_PER_PAGE - currentChars) {
                    addComponent(line);
                    lineIdx++;
                }
                continue;
            }

            addComponent(chunkLines.join('\n'));

            if (lineIdx < role.lines.length) {
                flushPage();
                addComponent(role.contHeader);
            }
        }
    }

    flushPage();
    return pages.filter(p => p.length > 0).length > 0 ? pages.filter(p => p.length > 0) : [[]];
}

export function buildViewMembersComponents(faction: FactionWithMemberRoles, page = 0): unknown[] {
    const pages           = paginateRoles(buildRoleData(faction));
    const totalPages      = pages.length;
    const safePage        = Math.min(Math.max(page, 0), totalPages - 1);
    const pageBlocks      = pages[safePage];
    const totalCharacters = faction.roles.reduce((sum, r) => sum + r.members.length, 0);

    const inner: unknown[] = [
        { type: 10, content: `## ${faction.name}` },
        { type: 10, content: `-# Owner: <@${faction.ownerId}>` },
        { type: 10, content: `**Total characters:** ${totalCharacters}` },
        { type: 14, divider: true },
    ];

    if (pageBlocks.length === 0) {
        inner.push({ type: 10, content: '*No roles defined.*' });
    } else {
        for (const block of pageBlocks) inner.push({ type: 10, content: block });
    }

    const components = buildPagedPanel(inner, safePage, totalPages, p => `faction_viewmembers_page:${faction.id}:${p}`);
    components.push({ type: 1, components: [{ type: 2, style: 1, label: 'Update', custom_id: `faction_viewmembers_update:${faction.id}` }] });

    return components;
}

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    // Always opens the (ephemeral) picker, even for a single faction — picking one posts its member list
    // publicly; see handleFactionPickView.
    const factions = await db.faction.findMany({
        where:   { guildId: interaction.guildId! },
        select:  { id: true, codeName: true, name: true },
        orderBy: { name: 'asc' },
    });

    if (factions.length === 0) {
        await interaction.editReply({
            flags:      MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'No factions exist in this server.' }] }],
        } as never);
        return;
    }

    await interaction.editReply({
        flags:      MessageFlags.IsComponentsV2,
        components: buildFactionPickerComponents(factions, 0, 'viewmembers'),
    } as never);
}
