import { MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { validateDisplayName, validateCodeName, FILTER_MESSAGES } from '../../../core/contentFilter.js';
import { extractField } from '../../../core/modalUtils.js';
import { DEFAULT_GRAPH_THEME, isGraphTheme } from '../../../core/roleGraph.js';
import { db } from '../../../db/index.js';
import { errorComponents } from './shared.js';

// customId: business_create_modal
export async function handleBusinessCreateModal(interaction: ModalSubmitInteraction): Promise<void> {
    const guildId = interaction.guildId!;
    const userId  = interaction.user.id;

    const nameResult     = validateDisplayName(extractField(interaction, 'name'));
    const codeNameResult = validateCodeName(extractField(interaction, 'code_name'));

    if (!nameResult.valid || !codeNameResult.valid) {
        const lines: string[] = [];
        if (!nameResult.valid)     lines.push(`**Display Name** ${FILTER_MESSAGES[nameResult.reason]}`);
        if (!codeNameResult.valid) lines.push(`**Code Name** ${FILTER_MESSAGES[codeNameResult.reason]}`);
        await interaction.reply({ flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2, components: errorComponents(lines.join('\n')) } as never);
        return;
    }

    const name     = nameResult.value;
    const codeName = codeNameResult.value;
    const rawTheme = extractField(interaction, 'background_theme');
    const backgroundTheme = isGraphTheme(rawTheme) ? rawTheme : DEFAULT_GRAPH_THEME;

    if (!name || !codeName) {
        await interaction.reply({ flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2, components: errorComponents('Both Display Name and Code Name are required.') } as never);
        return;
    }

    // Find an existing Discord role by name, or create one — the business-wide tag every employee gets.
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
            const created = await guild.roles.create({ name, reason: `KARC: business tag created for "${name}"` });
            discordRoleId = created.id;
        }
    } catch (err) {
        console.error('[handleBusinessCreateModal] Discord role error:', err);
        await interaction.reply({
            flags:      MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
            components: errorComponents('Failed to set up the Discord business tag. Make sure the bot has Manage Roles permission.'),
        } as never);
        return;
    }

    let business;
    try {
        business = await db.business.create({ data: { codeName, name, ownerId: userId, guildId, discordRoleId, backgroundTheme } });
    } catch (err) {
        if (!synced) await guild.roles.delete(discordRoleId, 'KARC: rolling back after DB error').catch(() => null);

        const isPrismaUnique = (err as { code?: string }).code === 'P2002';
        if (!isPrismaUnique) console.error('[handleBusinessCreateModal]', err);
        await interaction.reply({
            flags:      MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
            components: errorComponents(isPrismaUnique ? `A business with code name \`${codeName}\` already exists in this server.` : 'Something went wrong. Please try again.'),
        } as never);
        return;
    }

    const note = synced ? '\n-# An existing Discord role with this name was found and linked as the business tag.' : '';
    await interaction.reply({
        flags:      MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
        components: [{
            type:         17,
            accent_color: colors.success,
            components:   [{ type: 10, content: `## Business Created\n**${business.name}** (\`${business.codeName}\`) has been created. It starts out **closed** — open it with \`/business open\`.${note}` }],
        }],
    } as never);
}
