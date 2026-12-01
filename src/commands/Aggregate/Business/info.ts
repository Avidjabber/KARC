import { ChatInputCommandInteraction, Collection, Guild, GuildMember, MessageFlags } from 'discord.js';
import { buildPagedPanel, paginate } from '../../../core/pagination.js';
import { DEFAULT_GRAPH_THEME, GRAPH_THEME_OPTIONS } from '../../../core/roleGraph.js';
import { db } from '../../../db/index.js';
import { errorComponents, findBusinessByCode, statusLabel } from './shared.js';

// Each employee is one text display, so Discord's 4000-char text cap is the constraint, not component count:
// header (~470, with 200-char name and code name) + services (up to SERVICES_MAX_CHARS + label) + 18 × 170 per
// page stays under it.
const PAGE_SIZE = 18;
const ENTRY_MAX_LENGTH = 170;

/** Loads a business with everything the info view needs, employees ordered by rank then character name. */
export function fetchInfoBusiness(businessId: string) {
    return db.business.findUnique({
        where:   { id: businessId },
        include: {
            employees: {
                include: { businessRole: { select: { name: true, position: true } }, character: { select: { name: true } } },
                orderBy: [{ businessRole: { position: 'desc' } }, { character: { name: 'asc' } }],
            },
        },
    });
}

export type InfoBusiness = NonNullable<Awaited<ReturnType<typeof fetchInfoBusiness>>>;

export async function buildBusinessInfoComponents(guild: Guild, business: InfoBusiness, page: number): Promise<unknown[]> {
    const { items: pageEmployees, page: safePage, totalPages } = paginate(business.employees, page, PAGE_SIZE);

    // Batch-fetch Discord handles for the owner + current page
    const userIds = [...new Set([business.ownerId, ...pageEmployees.map(e => e.userId)])];
    const fetched: Collection<string, GuildMember> = await guild.members.fetch({ user: userIds }).catch(() => new Collection<string, GuildMember>());
    const handle = (id: string) => fetched.get(id)?.displayName ?? id;
    const theme  = GRAPH_THEME_OPTIONS.find(o => o.value === business.backgroundTheme) ?? GRAPH_THEME_OPTIONS.find(o => o.value === DEFAULT_GRAPH_THEME)!;

    const inner: unknown[] = [
        { type: 10, content: `## ${business.name}` },
        { type: 10, content: `-# ${business.codeName} — ${handle(business.ownerId)} · Theme: ${theme.label}\n**Status:** ${statusLabel(business.isOpen)}` },
        { type: 10, content: `**Services**\n${business.services ?? '*No services listed yet.*'}` },
        { type: 14, divider: true },
    ];

    if (business.employees.length === 0) {
        inner.push({ type: 10, content: '*No employees yet.*' });
    } else {
        for (const e of pageEmployees) {
            inner.push({
                type:    10,
                content: `${e.businessRole.position} - **${e.businessRole.name}** : ${e.character.name}\n*${handle(e.userId)}*`.slice(0, ENTRY_MAX_LENGTH),
            });
        }
    }

    const components = buildPagedPanel(inner, safePage, totalPages, p => `business_info_page:${business.id}:${p}`);

    // The status button carries the state it sets, so two people clicking at once can't flip it back.
    const statusButton = business.isOpen
        ? { type: 2, style: 4, label: 'Close Business', custom_id: `business_info_status:${business.id}:closed:${safePage}` }
        : { type: 2, style: 3, label: 'Open Business',  custom_id: `business_info_status:${business.id}:open:${safePage}` };

    components.push({
        type: 1,
        components: [
            { type: 2, style: 2, label: 'Done',           custom_id: `business_info_done:${business.id}` },
            { type: 2, style: 1, label: 'Business Stats', custom_id: `business_info_stats:${business.id}` },
            statusButton,
            { type: 2, style: 2, label: 'Edit Business',  custom_id: `business_info_edit:${business.id}` },
        ],
    });

    return components;
}

/** Employees per rank, highest rank first — the Business Stats view, mirroring Faction Stats. */
export async function buildBusinessStatsComponents(guild: Guild, business: { id: string; name: string; codeName: string; ownerId: string }): Promise<unknown[]> {
    const ranks     = await db.businessRole.findMany({
        where:   { businessId: business.id },
        orderBy: { position: 'desc' },
        include: { _count: { select: { employees: true } } },
    });
    const owner     = await guild.members.fetch(business.ownerId).catch(() => null);
    const ownerName = owner?.displayName ?? business.ownerId;

    const inner: unknown[] = [
        { type: 10, content: `## ${business.name}` },
        { type: 10, content: `-# ${business.codeName} — ${ownerName}` },
        { type: 14, divider: true },
        ...(ranks.length === 0
            ? [{ type: 10, content: '*No ranks defined.*' }]
            : ranks.map(r => {
                const count = r._count.employees;
                return { type: 10, content: `**${r.position} — ${r.name}** : ${count} ${count === 1 ? 'employee' : 'employees'}` };
            })),
    ];

    return [
        { type: 17, components: inner },
        { type: 1, components: [
            { type: 2, style: 2, label: 'Done', custom_id: `business_info_done:${business.id}` },
            { type: 2, style: 2, label: 'Back', custom_id: `business_info_page:${business.id}:0` },
        ] },
    ];
}

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const codeName = interaction.options.getString('code_name', true);

    const found    = await findBusinessByCode(codeName, interaction.guildId!);
    const business = found ? await fetchInfoBusiness(found.id) : null;

    if (!business) {
        await interaction.editReply({
            flags:      MessageFlags.IsComponentsV2,
            components: errorComponents(`No business with code name \`${codeName}\` exists in this server.`),
        } as never);
        return;
    }

    await interaction.editReply({
        flags:      MessageFlags.IsComponentsV2,
        components: await buildBusinessInfoComponents(interaction.guild!, business, 0),
    } as never);
}
