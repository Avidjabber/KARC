import { ChatInputCommandInteraction, Collection, Guild, GuildMember, MessageFlags } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { DEFAULT_GRAPH_THEME, GRAPH_THEME_OPTIONS } from '../../../core/roleGraph.js';
import { buildPagedPanel, paginate } from '../../../core/pagination.js';
import { db } from '../../../db/index.js';
import { factionAdapter } from '../../../core/groups/adapter.js';

// Each member is one text display, so components aren't the constraint — Discord's 4000-char text cap is.
// The header can run ~470 chars (200-char name and code name), leaving 20 × ENTRY_MAX_LENGTH under the cap.
const PAGE_SIZE = 20;
const ENTRY_MAX_LENGTH = 170;

type FactionWithMembers = {
    id:              string;
    name:            string;
    codeName:        string;
    ownerId:         string;
    guildId:         string;
    backgroundTheme: string;
    members:  Array<{
        userId:    string;
        character: { name: string };
        factionRole: { name: string; position: number };
    }>;
};

export type FactionWithStats = {
    id:       string;
    name:     string;
    codeName: string;
    ownerId:  string;
    roles:    Array<{ name: string; position: number; _count: { members: number } }>;
};

export async function buildInfoComponents(guild: Guild, faction: FactionWithMembers, page: number): Promise<unknown[]> {
    const { items: pageMembers, page: safePage, totalPages } = paginate(faction.members, page, PAGE_SIZE);

    // Batch-fetch Discord handles for the owner + current page
    const userIds = [...new Set([faction.ownerId, ...pageMembers.map(m => m.userId)])];
    const fetched: Collection<string, GuildMember> = userIds.length > 0
        ? await guild.members.fetch({ user: userIds }).catch(() => new Collection<string, GuildMember>())
        : new Collection<string, GuildMember>();
    const handle = (id: string) => fetched.get(id)?.displayName ?? id;
    const theme  = GRAPH_THEME_OPTIONS.find(o => o.value === faction.backgroundTheme)
        ?? GRAPH_THEME_OPTIONS.find(o => o.value === DEFAULT_GRAPH_THEME)!;

    const inner: unknown[] = [
        { type: 10, content: `## ${faction.name}` },
        { type: 10, content: `-# ${faction.codeName} — ${handle(faction.ownerId)} · Theme: ${theme.label}` },
        { type: 14, divider: true },
    ];

    if (faction.members.length === 0) {
        inner.push({ type: 10, content: '*No members yet.*' });
    } else {
        for (const m of pageMembers) {
            inner.push({
                type:    10,
                content: `${m.factionRole.position} - **${m.factionRole.name}** : ${m.character.name}\n*${handle(m.userId)}*`.slice(0, ENTRY_MAX_LENGTH),
            });
        }
    }

    const components = buildPagedPanel(inner, safePage, totalPages, p => `faction_info_page:${faction.id}:${p}`);

    return [
        ...components,
        {
            type: 1,
            components: [
                { type: 2, style: 2, label: 'Done',        custom_id: `faction_info_done:${faction.id}` },
                { type: 2, style: 1, label: 'Faction Stats', custom_id: `faction_info_stats:${faction.id}` },
                { type: 2, style: 2, label: 'Edit Faction',  custom_id: `faction_info_edit:${faction.id}` },
            ],
        },
    ];
}

/** Loads a faction with everything the info view needs, members ordered by rank then character name. */
export function fetchInfoFaction(factionId: string) {
    return db.faction.findUnique({
        where:   { id: factionId },
        include: {
            members: {
                include:  { factionRole: { select: { name: true, position: true } }, character: { select: { name: true } } },
                orderBy:  [{ factionRole: { position: 'desc' } }, { character: { name: 'asc' } }],
            },
        },
    });
}

export async function buildStatsComponents(guild: Guild, faction: FactionWithStats): Promise<unknown[]> {
    const ownerMember = await guild.members.fetch(faction.ownerId).catch(() => null);
    const ownerName   = ownerMember?.displayName ?? faction.ownerId;

    const inner: unknown[] = [
        { type: 10, content: `## ${faction.name}` },
        { type: 10, content: `-# ${faction.codeName} — ${ownerName}` },
        { type: 14, divider: true },
    ];

    if (faction.roles.length === 0) {
        inner.push({ type: 10, content: '*No ranks defined.*' });
    } else {
        for (const role of faction.roles) {
            const count = role._count.members;
            inner.push({
                type:    10,
                content: `**${role.position} — ${role.name}** : ${count} ${count === 1 ? 'member' : 'members'}`,
            });
        }
    }

    return [
        { type: 17, components: inner },
        {
            type: 1,
            components: [
                { type: 2, style: 2, label: 'Done', custom_id: `faction_info_done:${faction.id}` },
                { type: 2, style: 2, label: 'Back', custom_id: `faction_info_page:${faction.id}:0` },
            ],
        },
    ];
}

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const codeName = interaction.options.getString('code_name', true);

    const found   = await factionAdapter.findGroupByCode(interaction.guildId!, codeName);
    const faction = found ? await fetchInfoFaction(found.id) : null;

    if (!faction) {
        await interaction.editReply({
            flags:      MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: `No faction with code name \`${codeName}\` exists in this server.` }] }],
        } as never);
        return;
    }

    const components = await buildInfoComponents(interaction.guild!, faction, 0);
    await interaction.editReply({
        flags:      MessageFlags.IsComponentsV2,
        components,
    } as never);
}
