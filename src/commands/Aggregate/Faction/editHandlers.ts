import { ButtonInteraction, MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { validateDisplayName, validateCodeName, FILTER_MESSAGES } from '../../../core/contentFilter.js';
import { renameTagRole } from '../../../core/groups/discord.js';
import { extractField } from '../../../core/modalUtils.js';
import { isGraphTheme } from '../../../core/roleGraph.js';
import { db } from '../../../db/index.js';
import { buildFactionEditModal, canEditFaction } from './edit.js';
import { buildInfoComponents, fetchInfoFaction } from './info.js';

const NO_PERMISSION = 'Only the faction owner or members with Can Manage Faction can edit this faction.';

async function replyError(interaction: ButtonInteraction | ModalSubmitInteraction, content: string): Promise<void> {
    await interaction.reply({
        flags:      MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
        components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content }] }],
    } as never);
}

// customId: faction_info_edit:<factionId>
export async function handleFactionInfoEdit(interaction: ButtonInteraction): Promise<void> {
    const factionId = interaction.customId.split(':')[1];

    const faction = await db.faction.findUnique({ where: { id: factionId } });
    if (!faction || faction.guildId !== interaction.guildId) {
        await replyError(interaction, 'This faction no longer exists.');
        return;
    }
    if (!(await canEditFaction(faction, interaction))) {
        await replyError(interaction, NO_PERMISSION);
        return;
    }

    await interaction.showModal(buildFactionEditModal(faction) as never);
}

// customId: faction_edit_modal:<factionId>
export async function handleFactionEditModal(interaction: ModalSubmitInteraction): Promise<void> {
    const factionId = interaction.customId.split(':')[1];

    const faction = await db.faction.findUnique({ where: { id: factionId } });
    if (!faction || faction.guildId !== interaction.guildId) {
        await replyError(interaction, 'This faction no longer exists.');
        return;
    }
    // Re-checked on submit — permissions may have changed while the modal was open
    if (!(await canEditFaction(faction, interaction))) {
        await replyError(interaction, NO_PERMISSION);
        return;
    }

    const nameResult     = validateDisplayName(extractField(interaction, 'name'));
    const codeNameResult = validateCodeName(extractField(interaction, 'code_name'));
    const rawTheme       = extractField(interaction, 'background_theme');

    if (!nameResult.valid || !codeNameResult.valid) {
        const lines: string[] = [];
        if (!nameResult.valid)     lines.push(`**Display Name** ${FILTER_MESSAGES[nameResult.reason]}`);
        if (!codeNameResult.valid) lines.push(`**Code Name** ${FILTER_MESSAGES[codeNameResult.reason]}`);
        await replyError(interaction, lines.join('\n'));
        return;
    }

    const name            = nameResult.value;
    const codeName        = codeNameResult.value;
    const backgroundTheme = isGraphTheme(rawTheme) ? rawTheme : faction.backgroundTheme;

    if (!name || !codeName) {
        await replyError(interaction, 'Both Display Name and Code Name are required.');
        return;
    }

    try {
        await db.faction.update({ where: { id: factionId }, data: { name, codeName, backgroundTheme } });
    } catch (err) {
        const isPrismaUnique = (err as { code?: string }).code === 'P2002';
        if (!isPrismaUnique) console.error('[handleFactionEditModal]', err);
        await replyError(interaction, isPrismaUnique
            ? `A faction with code name \`${codeName}\` already exists in this server.`
            : 'Something went wrong. Please try again.');
        return;
    }

    // Keep the linked Discord faction tag in step with the display name
    const warning = await renameTagRole(interaction.guild!, faction.discordRoleId, faction.name, name, 'faction');

    // Refresh the info panel the Edit button lives on; fall back to a confirmation otherwise
    const updated = await fetchInfoFaction(factionId);
    if (interaction.isFromMessage() && updated) {
        await interaction.update({
            flags:      MessageFlags.IsComponentsV2,
            components: await buildInfoComponents(interaction.guild!, updated, 0),
        } as never);
    } else {
        await interaction.reply({
            flags:      MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.success, components: [{ type: 10, content: `## Faction Updated\n**${name}** (\`${codeName}\`) has been updated.` }] }],
        } as never);
    }

    if (warning) {
        await interaction.followUp({
            flags:      MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: warning }] }],
        } as never);
    }
}
