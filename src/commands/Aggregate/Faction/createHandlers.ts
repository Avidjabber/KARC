import { MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { validateDisplayName, validateCodeName, FILTER_MESSAGES } from '../../../core/contentFilter.js';
import { extractField } from '../../../core/modalUtils.js';
import { DEFAULT_GRAPH_THEME, isGraphTheme } from '../../../core/roleGraph.js';
import { db } from '../../../db/index.js';

// customId: faction_create_modal
export async function handleFactionCreateModal(interaction: ModalSubmitInteraction): Promise<void> {
    const rawName     = extractField(interaction, 'name');
    const rawCodeName = extractField(interaction, 'code_name');
    const rawTheme    = extractField(interaction, 'background_theme');
    const guildId     = interaction.guildId!;
    const userId      = interaction.user.id;

    const nameResult     = validateDisplayName(rawName);
    const codeNameResult = validateCodeName(rawCodeName);

    if (!nameResult.valid || !codeNameResult.valid) {
        const lines: string[] = [];
        if (!nameResult.valid)     lines.push(`**Display Name** ${FILTER_MESSAGES[nameResult.reason]}`);
        if (!codeNameResult.valid) lines.push(`**Code Name** ${FILTER_MESSAGES[codeNameResult.reason]}`);

        await interaction.reply({
            flags:      MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: lines.join('\n') }] }],
        } as never);
        return;
    }

    const name     = nameResult.value;
    const codeName = codeNameResult.value;
    const backgroundTheme = isGraphTheme(rawTheme) ? rawTheme : DEFAULT_GRAPH_THEME;

    if (!name || !codeName) {
        await interaction.reply({
            flags:      MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'Both Display Name and Code Name are required.' }] }],
        } as never);
        return;
    }

    // Find an existing Discord role by name, or create one — this is the faction-wide tag
    // applied to every member on top of their specific role tag.
    const guild = interaction.guild!;
    let discordRoleId: string;
    let synced = false;
    try {
        await guild.roles.fetch();
        const existing = guild.roles.cache.find(r => r.name === name);
        if (existing) {
            discordRoleId = existing.id;
            synced        = true;
        } else {
            const created = await guild.roles.create({
                name,
                reason: `KARC: faction tag created for "${name}"`,
            });
            discordRoleId = created.id;
        }
    } catch (err) {
        console.error('[handleFactionCreateModal] Discord role error:', err);
        await interaction.reply({
            flags:      MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'Failed to set up the Discord faction tag. Make sure the bot has Manage Roles permission.' }] }],
        } as never);
        return;
    }

    let faction;
    try {
        faction = await db.faction.create({
            data: { codeName, name, ownerId: userId, guildId, discordRoleId, backgroundTheme },
        });
    } catch (err) {
        if (!synced) await guild.roles.delete(discordRoleId, 'KARC: rolling back after DB error').catch(() => null);

        const isPrismaUnique = (err as { code?: string }).code === 'P2002';
        const content = isPrismaUnique
            ? `A faction with code name \`${codeName}\` already exists in this server.`
            : 'Something went wrong. Please try again.';
        if (!isPrismaUnique) console.error('[handleFactionCreateModal]', err);

        await interaction.reply({
            flags:      MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content }] }],
        } as never);
        return;
    }

    const note = synced ? '\n-# An existing Discord role with this name was found and linked as the faction tag.' : '';
    await interaction.reply({
        flags:      MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
        components: [{
            type:         17,
            accent_color: colors.success,
            components:   [{ type: 10, content: `## Faction Created\n**${faction.name}** (\`${faction.codeName}\`) has been created.${note}` }],
        }],
    } as never);
}
