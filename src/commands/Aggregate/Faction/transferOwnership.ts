import { ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { isServerAdmin } from '../../../core/permissions.js';
import { findFactionByCode } from './shared.js';

const TRANSFER_TIMEOUT_MS = 10 * 60 * 1000;

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const codeName   = interaction.options.getString('code_name', true);
    const targetUser = interaction.options.getUser('user', true);
    const guildId    = interaction.guildId!;
    const userId     = interaction.user.id;

    if (targetUser.bot) {
        await interaction.editReply({
            flags:      MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'You cannot transfer ownership to a bot.' }] }],
        } as never);
        return;
    }

    const member = await interaction.guild!.members.fetch(targetUser.id).catch(() => null);
    if (!member) {
        await interaction.editReply({
            flags:      MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: `<@${targetUser.id}> is not a member of this server.` }] }],
        } as never);
        return;
    }

    const faction = await findFactionByCode(codeName, guildId);

    if (!faction) {
        await interaction.editReply({
            flags:      MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: `No faction with code name \`${codeName}\` exists in this server.` }] }],
        } as never);
        return;
    }

    if (faction.ownerId !== userId && !isServerAdmin(interaction)) {
        await interaction.editReply({
            flags:      MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'Only the faction owner or an Administrator can transfer this faction.' }] }],
        } as never);
        return;
    }

    if (targetUser.id === faction.ownerId) {
        await interaction.editReply({
            flags:      MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: targetUser.id === userId ? 'You are already the owner.' : `<@${targetUser.id}> already owns this faction.` }] }],
        } as never);
        return;
    }

    // The ids carry the current owner (not the requester, who may be an Administrator) so accepting can
    // check ownership hasn't changed since the request was made.
    const acceptId  = `faction_transfer_accept:${faction.id}:${faction.ownerId}:${targetUser.id}`;
    const rejectId  = `faction_transfer_reject:${faction.id}:${faction.ownerId}:${targetUser.id}`;
    const requester = faction.ownerId === userId ? `<@${userId}>` : `<@${userId}> (Administrator, on behalf of owner <@${faction.ownerId}>)`;

    await interaction.editReply({
        flags:      MessageFlags.IsComponentsV2,
        components: [{ type: 17, accent_color: colors.info, components: [{ type: 10, content: `Transfer request sent to <@${targetUser.id}>.` }] }],
    } as never);

    const msg = await interaction.followUp({
        flags:      MessageFlags.IsComponentsV2,
        components: [{
            type:         17,
            accent_color: colors.warning,
            components: [
                {
                    type:    10,
                    content: `<@${targetUser.id}>, ${requester} wants to transfer ownership of **${faction.name}** (\`${faction.codeName}\`) to you.\n\nDo you accept? *This request expires in 10 minutes.*`,
                },
                {
                    type:       1,
                    components: [
                        { type: 2, style: 3, label: 'Accept', custom_id: acceptId },
                        { type: 2, style: 4, label: 'Reject', custom_id: rejectId },
                    ],
                },
            ],
        }],
    } as never);

    setTimeout(async () => {
        await (msg as { edit: (data: unknown) => Promise<unknown> }).edit({
            flags:      MessageFlags.IsComponentsV2,
            components: [{
                type:       17,
                components: [{
                    type:    10,
                    content: `~~<@${targetUser.id}>, ${requester} wants to transfer ownership of **${faction.name}** (\`${faction.codeName}\`) to you.~~\n\n*This transfer request has expired.*`,
                }],
            }],
        }).catch(() => null);
    }, TRANSFER_TIMEOUT_MS);
}
