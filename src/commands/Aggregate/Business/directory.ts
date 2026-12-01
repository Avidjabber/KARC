import { ButtonInteraction, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { buildDirectoryComponents, DIRECTORY_UPDATE_ID } from '../../../core/businessDirectory.js';
import { colors } from '../../../core/colors.js';
import { replacePostsWithButton } from '../../../core/groups/publicPosts.js';
import { db } from '../../../db/index.js';
import { errorComponents } from './shared.js';

// /business directory — posts the live business directory (see core/businessDirectory.ts) in this channel,
// replacing any earlier directory here.

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const guildId = interaction.guildId!;
    const channel = interaction.channel;

    // Sent as a normal channel message (not an interaction follow-up) so the bot can keep editing it later.
    if (!channel?.isSendable()) {
        await interaction.editReply({ flags: MessageFlags.IsComponentsV2, components: errorComponents('I cannot post in this channel.') } as never);
        return;
    }

    let posted;
    try {
        posted = await channel.send({ flags: MessageFlags.IsComponentsV2, components: await buildDirectoryComponents(guildId, 0) } as never);
    } catch (err) {
        console.error('[business directory] post failed:', err);
        await interaction.editReply({
            flags:      MessageFlags.IsComponentsV2,
            components: errorComponents('I could not post here. Make sure the bot can send messages in this channel.'),
        } as never);
        return;
    }

    // One directory per channel: drop the old ones here, then record the new one for live updates.
    await replacePostsWithButton(interaction.client, posted.channelId, `${DIRECTORY_UPDATE_ID}:`, posted.id, false);
    await db.businessDirectoryPost.deleteMany({ where: { guildId, channelId: posted.channelId } });
    await db.businessDirectoryPost.create({ data: { guildId, channelId: posted.channelId, messageId: posted.id } });

    await interaction.editReply({
        flags:      MessageFlags.IsComponentsV2,
        components: [{ type: 17, accent_color: colors.success, components: [{ type: 10, content:
            'Posted the business directory in this channel. It updates itself when a business opens, closes, or changes, and anyone can press **Update** to refresh it.' }] }],
    } as never);
}

// customId: business_dir_page:<page>   and   business_dir_update:<page>
export async function handleDirectoryPage(interaction: ButtonInteraction): Promise<void> {
    const page = parseInt(interaction.customId.split(':')[1] ?? '0', 10);
    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: await buildDirectoryComponents(interaction.guildId!, page),
    } as never);
}
