import { ButtonInteraction, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { buildPickList } from '../../../core/pagination.js';
import { db } from '../../../db/index.js';
import { buildBusinessInfoComponents, fetchInfoBusiness } from './info.js';
import { errorComponents, statusLabel } from './shared.js';

function fetchBusinessesForList(guildId: string) {
    return db.business.findMany({
        where:   { guildId },
        select:  { id: true, name: true, codeName: true, isOpen: true, _count: { select: { employees: true } } },
        orderBy: { name: 'asc' },
    });
}

type ListedBusiness = Awaited<ReturnType<typeof fetchBusinessesForList>>[number];

const noBusinesses = errorComponents('No businesses exist in this server.');

function buildBusinessListComponents(businesses: ListedBusiness[], page: number): unknown[] {
    const openCount = businesses.filter(b => b.isOpen).length;

    return buildPickList({
        header: `## Businesses\n-# ${businesses.length} ${businesses.length === 1 ? 'business' : 'businesses'} in this server · ${openCount} open`,
        items:  businesses.map(b => {
            const count = b._count.employees;
            return {
                text:     `**${b.name}** — ${statusLabel(b.isOpen)} · ${count} ${count === 1 ? 'employee' : 'employees'}\n-# ${b.codeName}`,
                customId: `business_list_info:${b.id}`,
                label:    'Info',
            };
        }),
        page,
        pageId: p => `business_list_page:${p}`,
    });
}

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const businesses = await fetchBusinessesForList(interaction.guildId!);

    await interaction.editReply({
        flags:      MessageFlags.IsComponentsV2,
        components: businesses.length === 0 ? noBusinesses : buildBusinessListComponents(businesses, 0),
    } as never);
}

// customId: business_list_page:<page>
export async function handleBusinessListPage(interaction: ButtonInteraction): Promise<void> {
    const page       = parseInt(interaction.customId.split(':')[1] ?? '0', 10);
    const businesses = await fetchBusinessesForList(interaction.guildId!);

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: businesses.length === 0 ? noBusinesses : buildBusinessListComponents(businesses, page),
    } as never);
}

// customId: business_list_info:<businessId>
export async function handleBusinessListInfo(interaction: ButtonInteraction): Promise<void> {
    const businessId = interaction.customId.split(':')[1];

    const business = await fetchInfoBusiness(businessId);
    if (!business || business.guildId !== interaction.guildId) {
        await interaction.update({ flags: MessageFlags.IsComponentsV2, components: errorComponents('This business no longer exists.') } as never);
        return;
    }

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: await buildBusinessInfoComponents(interaction.guild!, business, 0),
    } as never);
}
