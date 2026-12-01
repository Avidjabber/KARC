import { ButtonInteraction, MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { refreshBusinessDirectories } from '../../../core/businessDirectory.js';
import { validateDisplayName, validateCodeName, FILTER_MESSAGES } from '../../../core/contentFilter.js';
import { renameTagRole } from '../../../core/groups/discord.js';
import { extractField } from '../../../core/modalUtils.js';
import { isGraphTheme } from '../../../core/roleGraph.js';
import { db } from '../../../db/index.js';
import { buildBusinessModal } from './create.js';
import { buildBusinessInfoComponents, buildBusinessStatsComponents, fetchInfoBusiness } from './info.js';
import { canManageBusiness, errorComponents, NO_MANAGE_PERMISSION, parseServices } from './shared.js';

const GONE = 'This business no longer exists.';

async function replyError(interaction: ButtonInteraction | ModalSubmitInteraction, content: string): Promise<void> {
    await interaction.reply({ flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2, components: errorComponents(content) } as never);
}

// customId: business_info_page:<businessId>:<page>
export async function handleBusinessInfoPage(interaction: ButtonInteraction): Promise<void> {
    const [, businessId, pageStr] = interaction.customId.split(':');

    const business = await fetchInfoBusiness(businessId);
    if (!business || business.guildId !== interaction.guildId) {
        await interaction.update({ flags: MessageFlags.IsComponentsV2, components: errorComponents(GONE) } as never);
        return;
    }

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: await buildBusinessInfoComponents(interaction.guild!, business, parseInt(pageStr ?? '0', 10)),
    } as never);
}

// customId: business_info_status:<businessId>:<open|closed>:<page>
export async function handleBusinessInfoStatus(interaction: ButtonInteraction): Promise<void> {
    const [, businessId, state, pageStr] = interaction.customId.split(':');

    const business = await db.business.findUnique({ where: { id: businessId } });
    if (!business || business.guildId !== interaction.guildId) {
        await interaction.update({ flags: MessageFlags.IsComponentsV2, components: errorComponents(GONE) } as never);
        return;
    }
    if (!(await canManageBusiness(business, interaction))) {
        await replyError(interaction, NO_MANAGE_PERMISSION);
        return;
    }

    await db.business.update({ where: { id: businessId }, data: { isOpen: state === 'open' } });

    const updated = await fetchInfoBusiness(businessId);
    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: updated
            ? await buildBusinessInfoComponents(interaction.guild!, updated, parseInt(pageStr ?? '0', 10))
            : errorComponents(GONE),
    } as never);

    // Redraw every business directory in the server (best-effort, after replying)
    void refreshBusinessDirectories(interaction.client, interaction.guildId!);
}

// customId: business_info_stats:<businessId>
export async function handleBusinessInfoStats(interaction: ButtonInteraction): Promise<void> {
    const businessId = interaction.customId.split(':')[1];

    const business = await db.business.findUnique({ where: { id: businessId } });
    if (!business || business.guildId !== interaction.guildId) {
        await interaction.update({ flags: MessageFlags.IsComponentsV2, components: errorComponents(GONE) } as never);
        return;
    }

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: await buildBusinessStatsComponents(interaction.guild!, business),
    } as never);
}

// customId: business_info_done:<businessId>
export async function handleBusinessInfoDone(interaction: ButtonInteraction): Promise<void> {
    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: [{ type: 17, components: [{ type: 10, content: '-# Business info closed.' }] }],
    } as never);
}

// customId: business_info_edit:<businessId>
export async function handleBusinessInfoEdit(interaction: ButtonInteraction): Promise<void> {
    const businessId = interaction.customId.split(':')[1];

    const business = await db.business.findUnique({ where: { id: businessId } });
    if (!business || business.guildId !== interaction.guildId) {
        await replyError(interaction, GONE);
        return;
    }
    if (!(await canManageBusiness(business, interaction))) {
        await replyError(interaction, NO_MANAGE_PERMISSION);
        return;
    }

    await interaction.showModal(buildBusinessModal(`business_edit_modal:${business.id}`, 'Edit Business', business) as never);
}

// customId: business_edit_modal:<businessId>
export async function handleBusinessEditModal(interaction: ModalSubmitInteraction): Promise<void> {
    const businessId = interaction.customId.split(':')[1];

    const business = await db.business.findUnique({ where: { id: businessId } });
    if (!business || business.guildId !== interaction.guildId) {
        await replyError(interaction, GONE);
        return;
    }
    // Re-checked on submit — permissions may have changed while the modal was open
    if (!(await canManageBusiness(business, interaction))) {
        await replyError(interaction, NO_MANAGE_PERMISSION);
        return;
    }

    const nameResult     = validateDisplayName(extractField(interaction, 'name'));
    const codeNameResult = validateCodeName(extractField(interaction, 'code_name'));

    if (!nameResult.valid || !codeNameResult.valid) {
        const lines: string[] = [];
        if (!nameResult.valid)     lines.push(`**Display Name** ${FILTER_MESSAGES[nameResult.reason]}`);
        if (!codeNameResult.valid) lines.push(`**Code Name** ${FILTER_MESSAGES[codeNameResult.reason]}`);
        await replyError(interaction, lines.join('\n'));
        return;
    }

    const name            = nameResult.value;
    const codeName        = codeNameResult.value;
    const rawTheme        = extractField(interaction, 'background_theme');
    const backgroundTheme = isGraphTheme(rawTheme) ? rawTheme : business.backgroundTheme;

    const services = parseServices(extractField(interaction, 'services'));
    if ('error' in services) {
        await replyError(interaction, services.error);
        return;
    }

    if (!name || !codeName) {
        await replyError(interaction, 'Both Display Name and Code Name are required.');
        return;
    }

    try {
        await db.business.update({ where: { id: businessId }, data: { name, codeName, backgroundTheme, services: services.value } });
    } catch (err) {
        const isPrismaUnique = (err as { code?: string }).code === 'P2002';
        if (!isPrismaUnique) console.error('[handleBusinessEditModal]', err);
        await replyError(interaction, isPrismaUnique
            ? `A business with code name \`${codeName}\` already exists in this server.`
            : 'Something went wrong. Please try again.');
        return;
    }

    // Keep the linked Discord business tag in step with the display name
    const warning = await renameTagRole(interaction.guild!, business.discordRoleId, business.name, name, 'business');

    // Refresh the info panel the Edit button lives on
    const updated = await fetchInfoBusiness(businessId);
    if (interaction.isFromMessage() && updated) {
        await interaction.update({
            flags:      MessageFlags.IsComponentsV2,
            components: await buildBusinessInfoComponents(interaction.guild!, updated, 0),
        } as never);
    } else {
        await interaction.reply({
            flags:      MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.success, components: [{ type: 10, content: `## Business Updated\n**${name}** (\`${codeName}\`) has been updated.` }] }],
        } as never);
    }

    if (warning) {
        await interaction.followUp({ flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2, components: errorComponents(warning) } as never);
    }

    // Redraw every business directory in the server (best-effort, after replying)
    void refreshBusinessDirectories(interaction.client, interaction.guildId!);
}
