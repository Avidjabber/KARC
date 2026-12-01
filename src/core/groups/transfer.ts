import { ButtonInteraction, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { colors } from '../colors.js';
import { isServerAdmin } from '../permissions.js';
import { adapterFor, GroupAdapter } from './adapter.js';

// /faction transferownership and /business transferownership — the owner (or an Administrator, acting on the
// owner's behalf) offers ownership to another member, who must accept within 10 minutes. The buttons carry the
// owner at the time of the request, so accepting fails if ownership changed in the meantime.
// Ids: gt_ok / gt_no:<kind>:<groupId>:<ownerId>:<targetUserId>

const TRANSFER_TIMEOUT_MS = 10 * 60 * 1000;

function errorComponents(content: string): unknown[] {
    return [{ type: 17, accent_color: colors.error, components: [{ type: 10, content }] }];
}

export async function executeTransfer(adapter: GroupAdapter, interaction: ChatInputCommandInteraction): Promise<void> {
    const codeName   = interaction.options.getString('code_name', true);
    const targetUser = interaction.options.getUser('user', true);
    const userId     = interaction.user.id;

    const fail = (content: string) => interaction.editReply({ flags: MessageFlags.IsComponentsV2, components: errorComponents(content) } as never);

    if (targetUser.bot) return void await fail('You cannot transfer ownership to a bot.');

    const member = await interaction.guild!.members.fetch(targetUser.id).catch(() => null);
    if (!member) return void await fail(`<@${targetUser.id}> is not a member of this server.`);

    const group = await adapter.findGroupByCode(interaction.guildId!, codeName);
    if (!group) return void await fail(`No ${adapter.noun} with code name \`${codeName}\` exists in this server.`);
    if (group.ownerId !== userId && !isServerAdmin(interaction)) {
        return void await fail(`Only the ${adapter.noun} owner or an Administrator can transfer this ${adapter.noun}.`);
    }
    if (targetUser.id === group.ownerId) {
        return void await fail(targetUser.id === userId ? 'You are already the owner.' : `<@${targetUser.id}> already owns this ${adapter.noun}.`);
    }

    const ids       = `${adapter.kind}:${group.id}:${group.ownerId}:${targetUser.id}`;
    const requester = group.ownerId === userId ? `<@${userId}>` : `<@${userId}> (Administrator, on behalf of owner <@${group.ownerId}>)`;
    const request   = `<@${targetUser.id}>, ${requester} wants to transfer ownership of **${group.name}** (\`${group.codeName}\`) to you.`;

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
                { type: 1, components: [
                    { type: 2, style: 3, label: 'Accept', custom_id: `gt_ok:${ids}` },
                    { type: 2, style: 4, label: 'Reject', custom_id: `gt_no:${ids}` },
                ] },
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

function parseIds(customId: string): { adapter: GroupAdapter; groupId: string; ownerId: string; targetUserId: string } | null {
    const [, kind, groupId, ownerId, targetUserId] = customId.split(':');
    return kind && groupId && ownerId && targetUserId ? { adapter: adapterFor(kind), groupId, ownerId, targetUserId } : null;
}

async function rejectIfNotTarget(interaction: ButtonInteraction, targetUserId: string): Promise<boolean> {
    if (interaction.user.id === targetUserId) return false;
    await interaction.reply({ flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2, components: errorComponents('This request is not for you.') } as never);
    return true;
}

// customId: gt_ok:<kind>:<groupId>:<ownerId>:<targetUserId>
export async function handleTransferAccept(interaction: ButtonInteraction): Promise<void> {
    const parsed = parseIds(interaction.customId);
    if (!parsed) return;
    const { adapter, groupId, ownerId, targetUserId } = parsed;
    if (await rejectIfNotTarget(interaction, targetUserId)) return;

    const group = await adapter.getGroup(groupId);
    if (!group) {
        await interaction.update({ flags: MessageFlags.IsComponentsV2, components: errorComponents(`This ${adapter.noun} no longer exists.`) } as never);
        return;
    }
    if (group.ownerId !== ownerId) {
        await interaction.update({ flags: MessageFlags.IsComponentsV2, components: [{ type: 17, components: [{ type: 10, content: '*This transfer request is no longer valid.*' }] }] } as never);
        return;
    }

    await adapter.setOwner(groupId, targetUserId);

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: [{ type: 17, accent_color: colors.success, components: [{ type: 10, content:
            `## Ownership Transferred\n<@${targetUserId}> has accepted ownership of **${group.name}** (\`${group.codeName}\`).` }] }],
    } as never);
}

// customId: gt_no:<kind>:<groupId>:<ownerId>:<targetUserId>
export async function handleTransferReject(interaction: ButtonInteraction): Promise<void> {
    const parsed = parseIds(interaction.customId);
    if (!parsed) return;
    const { adapter, groupId, ownerId, targetUserId } = parsed;
    if (await rejectIfNotTarget(interaction, targetUserId)) return;

    const group = await adapter.getGroup(groupId);
    const name  = group ? `**${group.name}** (\`${group.codeName}\`)` : `the ${adapter.noun}`;

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content:
            `<@${targetUserId}> declined the ownership transfer of ${name} from <@${ownerId}>.` }] }],
    } as never);
}
