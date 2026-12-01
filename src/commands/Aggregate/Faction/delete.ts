import { ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { buildPickList } from '../../../core/pagination.js';
import { isServerAdmin } from '../../../core/permissions.js';
import { db } from '../../../db/index.js';

type Caller = Parameters<typeof isServerAdmin>[0] & { guildId: string | null; user: { id: string } };
type DeletableFaction = { id: string; name: string; codeName: string; ownerId: string };

/** Factions the caller may delete: every faction in the server for Administrators, otherwise the ones they own. */
export function fetchDeletableFactions(caller: Caller) {
    return db.faction.findMany({
        where:   isServerAdmin(caller) ? { guildId: caller.guildId! } : { guildId: caller.guildId!, ownerId: caller.user.id },
        select:  { id: true, name: true, codeName: true, ownerId: true },
        orderBy: { name: 'asc' },
    });
}

/** The faction, if it exists in this server and the caller may delete it (owner or Administrator). */
export async function findDeletableFaction(factionId: string, caller: Caller) {
    const faction = await db.faction.findUnique({ where: { id: factionId } });
    if (!faction || faction.guildId !== caller.guildId) return null;
    return faction.ownerId === caller.user.id || isServerAdmin(caller) ? faction : null;
}

export function buildDeleteListComponents(factions: DeletableFaction[], page: number): unknown[] {
    return buildPickList({
        header: `## Delete a Faction\n-# ${factions.length} faction(s) you can delete`,
        items:  factions.map(f => ({
            text:     `### ${f.name}\n-# ${f.codeName} · Owner: <@${f.ownerId}>`,
            customId: `faction_delete_pick:${f.id}`,
            label:    'Delete',
            style:    4,
        })),
        page,
        pageId: p => `faction_delete_page:${p}`,
    });
}

export function buildDeleteConfirmation(faction: DeletableFaction): object {
    return {
        type:       17,
        components: [
            { type: 10, content: `Are you sure you want to delete **${faction.name}** (\`${faction.codeName}\`), owned by <@${faction.ownerId}>?\n-# This removes the faction and all of its roles, members, and progressions from KARC's database. The Discord roles themselves are not deleted.` },
            { type: 1,  components: [
                { type: 2, style: 4, label: 'Delete', custom_id: `faction_delete_confirm:${faction.id}` },
                { type: 2, style: 2, label: 'Cancel', custom_id: 'faction_delete_cancel' },
            ]},
        ],
    };
}

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const factions = await fetchDeletableFactions(interaction);

    if (factions.length === 0) {
        await interaction.editReply({
            flags:      MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'There are no factions you can delete in this server.' }] }],
        } as never);
        return;
    }

    await interaction.editReply({
        flags:      MessageFlags.IsComponentsV2,
        components: factions.length === 1 ? [buildDeleteConfirmation(factions[0])] : buildDeleteListComponents(factions, 0),
    } as never);
}
