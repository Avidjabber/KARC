import { ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { buildPickList } from '../../../core/pagination.js';
import { db } from '../../../db/index.js';

export type ListedFaction = {
    id:       string;
    name:     string;
    codeName: string;
    _count:   { members: number };
};

export function fetchFactionsForList(guildId: string) {
    return db.faction.findMany({
        where:   { guildId },
        select:  { id: true, name: true, codeName: true, _count: { select: { members: true } } },
        orderBy: { name: 'asc' },
    });
}

export const noFactionsComponents = [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'No factions exist in this server.' }] }];

export function buildFactionListComponents(factions: ListedFaction[], page: number): unknown[] {
    return buildPickList({
        header: `## Factions\n-# ${factions.length} ${factions.length === 1 ? 'faction' : 'factions'} in this server`,
        items:  factions.map(f => {
            const count = f._count.members;
            return {
                text:     `**${f.name}** — ${count} ${count === 1 ? 'member' : 'members'}\n-# ${f.codeName}`,
                customId: `faction_list_info:${f.id}`,
                label:    'Info',
            };
        }),
        page,
        pageId: p => `faction_list_page:${p}`,
    });
}

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const factions = await fetchFactionsForList(interaction.guildId!);

    await interaction.editReply({
        flags:      MessageFlags.IsComponentsV2,
        components: factions.length === 0 ? noFactionsComponents : buildFactionListComponents(factions, 0),
    } as never);
}
