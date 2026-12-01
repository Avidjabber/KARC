import { ChatInputCommandInteraction, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { isServerAdmin } from '../../../core/permissions.js';
import { execute as adminSync } from './sync.js';

// Server-maintenance commands. Hidden from non-Administrators by default (server owners can change that in
// Server Settings → Integrations), and every subcommand re-checks Administrator below regardless.
export const data = new SlashCommandBuilder()
    .setName('admin')
    .setDescription('Server administration tools (Administrators only)')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand(sub =>
        sub
            .setName('sync')
            .setDescription('Re-link faction, business, career, and residence Discord roles for the whole server'),
    );

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    if (!isServerAdmin(interaction)) {
        await interaction.editReply({
            flags:      MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'Only an Administrator can use `/admin` commands.' }] }],
        } as never);
        return;
    }

    const sub = interaction.options.getSubcommand();
    if (sub === 'sync') return adminSync(interaction);
}
