import { ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { refreshBusinessDirectories } from '../../../core/businessDirectory.js';
import { db } from '../../../db/index.js';
import { canManageBusiness, errorComponents, findBusinessByCode, NO_MANAGE_PERMISSION, statusLabel } from './shared.js';

/** /business open and /business close — both set the status explicitly rather than toggling. */
export async function execute(interaction: ChatInputCommandInteraction, isOpen: boolean): Promise<void> {
    const codeName = interaction.options.getString('code_name', true);

    const business = await findBusinessByCode(codeName, interaction.guildId!);
    if (!business) {
        await interaction.editReply({
            flags:      MessageFlags.IsComponentsV2,
            components: errorComponents(`No business with code name \`${codeName}\` exists in this server.`),
        } as never);
        return;
    }

    if (!(await canManageBusiness(business, interaction))) {
        await interaction.editReply({ flags: MessageFlags.IsComponentsV2, components: errorComponents(NO_MANAGE_PERMISSION) } as never);
        return;
    }

    const content = business.isOpen === isOpen
        ? `**${business.name}** is already ${statusLabel(isOpen)}.`
        : `**${business.name}** is now ${statusLabel(isOpen)}.`;

    if (business.isOpen !== isOpen) {
        await db.business.update({ where: { id: business.id }, data: { isOpen } });
    }

    await interaction.editReply({
        flags:      MessageFlags.IsComponentsV2,
        components: [{ type: 17, accent_color: colors.success, components: [{ type: 10, content }] }],
    } as never);

    // Redraw every business directory in the server (best-effort, after replying)
    void refreshBusinessDirectories(interaction.client, interaction.guildId!);
}
