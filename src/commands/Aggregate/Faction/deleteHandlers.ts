import { ButtonInteraction, MessageFlags } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { db } from '../../../db/index.js';
import { buildDeleteConfirmation, buildDeleteListComponents, fetchDeletableFactions, findDeletableFaction } from './delete.js';

const NOT_ALLOWED = [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'This faction no longer exists, or you can no longer delete it.' }] }];

// customId: faction_delete_page:<page>
export async function handleFactionDeletePage(interaction: ButtonInteraction): Promise<void> {
    const page     = parseInt(interaction.customId.split(':')[1] ?? '0', 10);
    const factions = await fetchDeletableFactions(interaction);

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: factions.length === 0 ? NOT_ALLOWED : buildDeleteListComponents(factions, page),
    } as never);
}

// customId: faction_delete_pick:<factionId>
export async function handleFactionDeletePick(interaction: ButtonInteraction): Promise<void> {
    const faction = await findDeletableFaction(interaction.customId.slice('faction_delete_pick:'.length), interaction);

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: faction ? [buildDeleteConfirmation(faction)] : NOT_ALLOWED,
    } as never);
}

// customId: faction_delete_confirm:<factionId>
export async function handleFactionDeleteConfirm(interaction: ButtonInteraction): Promise<void> {
    const faction = await findDeletableFaction(interaction.customId.slice('faction_delete_confirm:'.length), interaction);

    if (!faction) {
        await interaction.update({ flags: MessageFlags.IsComponentsV2, components: NOT_ALLOWED } as never);
        return;
    }

    // Cascades to FactionRole, FactionRoleMember, and FactionRoleProgression — Discord roles are untouched.
    await db.faction.delete({ where: { id: faction.id } });

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: [{
            type:         17,
            accent_color: colors.success,
            components:   [{ type: 10, content: `**${faction.name}** (\`${faction.codeName}\`) has been deleted from KARC's database. Its Discord roles were left untouched.` }],
        }],
    } as never);
}

// customId: faction_delete_cancel
export async function handleFactionDeleteCancel(interaction: ButtonInteraction): Promise<void> {
    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: [{ type: 17, components: [{ type: 10, content: 'Cancelled.' }] }],
    } as never);
}
