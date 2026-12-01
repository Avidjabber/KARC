import { ButtonInteraction, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { isServerAdmin } from '../../../core/permissions.js';
import { db } from '../../../db/index.js';
import { errorComponents, findBusinessByCode } from './shared.js';

const TRANSFER_TIMEOUT_MS = 10 * 60 * 1000;

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const codeName   = interaction.options.getString('code_name', true);
    const targetUser = interaction.options.getUser('user', true);
    const userId     = interaction.user.id;

    const fail = (content: string) => interaction.editReply({ flags: MessageFlags.IsComponentsV2, components: errorComponents(content) } as never);

    if (targetUser.bot) return void await fail('You cannot transfer ownership to a bot.');

    const member = await interaction.guild!.members.fetch(targetUser.id).catch(() => null);
    if (!member) return void await fail(`<@${targetUser.id}> is not a member of this server.`);

    const business = await findBusinessByCode(codeName, interaction.guildId!);
    if (!business) return void await fail(`No business with code name \`${codeName}\` exists in this server.`);
    if (business.ownerId !== userId && !isServerAdmin(interaction)) {
        return void await fail('Only the business owner or an Administrator can transfer this business.');
    }
    if (targetUser.id === business.ownerId) {
        return void await fail(targetUser.id === userId ? 'You are already the owner.' : `<@${targetUser.id}> already owns this business.`);
    }

    // The ids carry the current owner (not the requester, who may be an Administrator) so accepting can
    // check ownership hasn't changed since the request was made.
    const acceptId  = `business_transfer_accept:${business.id}:${business.ownerId}:${targetUser.id}`;
    const rejectId  = `business_transfer_reject:${business.id}:${business.ownerId}:${targetUser.id}`;
    const requester = business.ownerId === userId ? `<@${userId}>` : `<@${userId}> (Administrator, on behalf of owner <@${business.ownerId}>)`;
    const request   = `<@${targetUser.id}>, ${requester} wants to transfer ownership of **${business.name}** (\`${business.codeName}\`) to you.`;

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
                { type: 10, content: `${request}\n\nDo you accept? *This request expires in 10 minutes.*` },
                { type: 1,  components: [
                    { type: 2, style: 3, label: 'Accept', custom_id: acceptId },
                    { type: 2, style: 4, label: 'Reject', custom_id: rejectId },
                ]},
            ],
        }],
    } as never);

    setTimeout(async () => {
        await (msg as { edit: (data: unknown) => Promise<unknown> }).edit({
            flags:      MessageFlags.IsComponentsV2,
            components: [{ type: 17, components: [{ type: 10, content: `~~${request}~~\n\n*This transfer request has expired.*` }] }],
        }).catch(() => null);
    }, TRANSFER_TIMEOUT_MS);
}

function parseCustomId(customId: string): { businessId: string; ownerId: string; targetUserId: string } | null {
    const [, businessId, ownerId, targetUserId] = customId.split(':');
    return businessId && ownerId && targetUserId ? { businessId, ownerId, targetUserId } : null;
}

// customId: business_transfer_accept:<businessId>:<ownerId>:<targetUserId>
export async function handleBusinessTransferAccept(interaction: ButtonInteraction): Promise<void> {
    const parsed = parseCustomId(interaction.customId);
    if (!parsed) return;
    const { businessId, ownerId, targetUserId } = parsed;

    if (interaction.user.id !== targetUserId) {
        await interaction.reply({ flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2, components: errorComponents('This request is not for you.') } as never);
        return;
    }

    const business = await db.business.findUnique({ where: { id: businessId } });
    if (!business) {
        await interaction.update({ flags: MessageFlags.IsComponentsV2, components: errorComponents('This business no longer exists.') } as never);
        return;
    }
    if (business.ownerId !== ownerId) {
        await interaction.update({
            flags:      MessageFlags.IsComponentsV2,
            components: [{ type: 17, components: [{ type: 10, content: '*This transfer request is no longer valid.*' }] }],
        } as never);
        return;
    }

    await db.business.update({ where: { id: businessId }, data: { ownerId: targetUserId } });

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: [{
            type:         17,
            accent_color: colors.success,
            components:   [{ type: 10, content: `## Ownership Transferred\n<@${targetUserId}> has accepted ownership of **${business.name}** (\`${business.codeName}\`).` }],
        }],
    } as never);
}

// customId: business_transfer_reject:<businessId>:<ownerId>:<targetUserId>
export async function handleBusinessTransferReject(interaction: ButtonInteraction): Promise<void> {
    const parsed = parseCustomId(interaction.customId);
    if (!parsed) return;
    const { businessId, ownerId, targetUserId } = parsed;

    if (interaction.user.id !== targetUserId) {
        await interaction.reply({ flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2, components: errorComponents('This request is not for you.') } as never);
        return;
    }

    const business = await db.business.findUnique({ where: { id: businessId } });
    const name     = business ? `**${business.name}** (\`${business.codeName}\`)` : 'the business';

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: [{
            type:         17,
            accent_color: colors.error,
            components:   [{ type: 10, content: `<@${targetUserId}> declined the ownership transfer of ${name} from <@${ownerId}>.` }],
        }],
    } as never);
}
