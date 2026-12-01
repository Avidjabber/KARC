import { ButtonInteraction, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { buildPickList } from '../../../core/pagination.js';
import { isServerAdmin } from '../../../core/permissions.js';
import { db } from '../../../db/index.js';
import { errorComponents } from './shared.js';

const NOT_ALLOWED = 'This business no longer exists, or you can no longer delete it.';

type Caller = Parameters<typeof isServerAdmin>[0] & { guildId: string | null; user: { id: string } };
type DeletableBusiness = { id: string; name: string; codeName: string; ownerId: string };

/** Businesses the caller may delete: every business in the server for Administrators, otherwise the ones they own. */
function fetchDeletableBusinesses(caller: Caller) {
    return db.business.findMany({
        where:   isServerAdmin(caller) ? { guildId: caller.guildId! } : { guildId: caller.guildId!, ownerId: caller.user.id },
        select:  { id: true, name: true, codeName: true, ownerId: true },
        orderBy: { name: 'asc' },
    });
}

/** The business, if it exists in this server and the caller may delete it (owner or Administrator). */
async function findDeletableBusiness(businessId: string, caller: Caller) {
    const business = await db.business.findUnique({ where: { id: businessId } });
    if (!business || business.guildId !== caller.guildId) return null;
    return business.ownerId === caller.user.id || isServerAdmin(caller) ? business : null;
}

function buildDeleteListComponents(businesses: DeletableBusiness[], page: number): unknown[] {
    return buildPickList({
        header: `## Delete a Business\n-# ${businesses.length} business(es) you can delete`,
        items:  businesses.map(b => ({
            text:     `### ${b.name}\n-# ${b.codeName} · Owner: <@${b.ownerId}>`,
            customId: `business_delete_pick:${b.id}`,
            label:    'Delete',
            style:    4,
        })),
        page,
        pageId: p => `business_delete_page:${p}`,
    });
}

function buildDeleteConfirmation(business: DeletableBusiness): object {
    return {
        type:       17,
        components: [
            { type: 10, content: `Are you sure you want to delete **${business.name}** (\`${business.codeName}\`), owned by <@${business.ownerId}>?\n-# This removes the business and all of its roles and employees from KARC's database. The Discord roles themselves are not deleted.` },
            { type: 1,  components: [
                { type: 2, style: 4, label: 'Delete', custom_id: `business_delete_confirm:${business.id}` },
                { type: 2, style: 2, label: 'Cancel', custom_id: 'business_delete_cancel' },
            ]},
        ],
    };
}

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const businesses = await fetchDeletableBusinesses(interaction);

    if (businesses.length === 0) {
        await interaction.editReply({ flags: MessageFlags.IsComponentsV2, components: errorComponents('There are no businesses you can delete in this server.') } as never);
        return;
    }

    await interaction.editReply({
        flags:      MessageFlags.IsComponentsV2,
        components: businesses.length === 1 ? [buildDeleteConfirmation(businesses[0])] : buildDeleteListComponents(businesses, 0),
    } as never);
}

// customId: business_delete_page:<page>
export async function handleBusinessDeletePage(interaction: ButtonInteraction): Promise<void> {
    const page       = parseInt(interaction.customId.split(':')[1] ?? '0', 10);
    const businesses = await fetchDeletableBusinesses(interaction);

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: businesses.length === 0 ? errorComponents(NOT_ALLOWED) : buildDeleteListComponents(businesses, page),
    } as never);
}

// customId: business_delete_pick:<businessId>
export async function handleBusinessDeletePick(interaction: ButtonInteraction): Promise<void> {
    const business = await findDeletableBusiness(interaction.customId.slice('business_delete_pick:'.length), interaction);

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: business ? [buildDeleteConfirmation(business)] : errorComponents(NOT_ALLOWED),
    } as never);
}

// customId: business_delete_confirm:<businessId>
export async function handleBusinessDeleteConfirm(interaction: ButtonInteraction): Promise<void> {
    const business = await findDeletableBusiness(interaction.customId.slice('business_delete_confirm:'.length), interaction);
    if (!business) {
        await interaction.update({ flags: MessageFlags.IsComponentsV2, components: errorComponents(NOT_ALLOWED) } as never);
        return;
    }

    // Cascades to BusinessRole and BusinessEmployee — Discord roles are untouched.
    await db.business.delete({ where: { id: business.id } });

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: [{
            type:         17,
            accent_color: colors.success,
            components:   [{ type: 10, content: `**${business.name}** (\`${business.codeName}\`) has been deleted from KARC's database. Its Discord roles were left untouched.` }],
        }],
    } as never);
}

// customId: business_delete_cancel
export async function handleBusinessDeleteCancel(interaction: ButtonInteraction): Promise<void> {
    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: [{ type: 17, components: [{ type: 10, content: 'Cancelled.' }] }],
    } as never);
}
