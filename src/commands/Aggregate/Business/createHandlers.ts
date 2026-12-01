import { MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { refreshBusinessDirectories } from '../../../core/businessDirectory.js';
import { validateDisplayName, validateCodeName, FILTER_MESSAGES } from '../../../core/contentFilter.js';
import { findOrCreateRole } from '../../../core/groups/discord.js';
import { extractField } from '../../../core/modalUtils.js';
import { DEFAULT_GRAPH_THEME, isGraphTheme } from '../../../core/roleGraph.js';
import { db } from '../../../db/index.js';
import { errorComponents, parseServices } from './shared.js';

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

    const services = parseServices(extractField(interaction, 'services'));
    if ('error' in services) {
        await interaction.reply({ flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2, components: errorComponents(services.error) } as never);
        return;
    }

    if (!name || !codeName) {
        await interaction.reply({ flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2, components: errorComponents('Both Display Name and Code Name are required.') } as never);
        return;
    }

    // Find an existing Discord role by name, or create one — the business-wide tag every employee gets.
    const guild = interaction.guild!;
    let discordRoleId: string;
    let synced: boolean;
    try {
        ({ id: discordRoleId, linked: synced } = await findOrCreateRole(guild, name, null, `KARC: business tag created for "${name}"`));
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
        business = await db.business.create({ data: { codeName, name, ownerId: userId, guildId, discordRoleId, backgroundTheme, services: services.value } });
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

    // Redraw every business directory in the server (best-effort, after replying)
    void refreshBusinessDirectories(interaction.client, interaction.guildId!);
}
