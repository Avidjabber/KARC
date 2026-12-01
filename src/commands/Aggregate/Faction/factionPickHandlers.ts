import { ButtonInteraction, MessageFlags } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { db } from '../../../db/index.js';
import { buildFactionPickerComponents, PickAction } from './factionPicker.js';
import { replacePublicPost } from './publicPosts.js';
import { buildRemoveMembersComponents, callerFrom, fetchManageableFactions, getRemoveAccess } from './removeMembers.js';
import { renderRoleView } from './role.js';
import { buildViewMembersComponents, fetchFactionWithMembers } from './viewMembers.js';

async function fetchFactionsForGuild(guildId: string) {
    return db.faction.findMany({
        where:   { guildId },
        select:  { id: true, codeName: true, name: true },
        orderBy: { name: 'asc' },
    });
}

const notFound = [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'This faction no longer exists.' }] }];
const noFactions = [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'No factions exist in this server.' }] }];

export async function handleFactionPickPage(interaction: ButtonInteraction): Promise<void> {
    const parts   = interaction.customId.split(':');
    const action  = parts[1] as PickAction;
    const page    = parseInt(parts[2] ?? '0', 10);
    const guildId = interaction.guildId!;

    // removemembers only lists the factions the caller can manage; the view pickers list every faction
    const factions = action === 'removemembers'
        ? await fetchManageableFactions(guildId, callerFrom(interaction))
        : await fetchFactionsForGuild(guildId);

    if (factions.length === 0) {
        await interaction.reply({ flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2, components: noFactions } as never);
        return;
    }

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: buildFactionPickerComponents(factions, page, action),
    } as never);
}

export async function handleFactionPickView(interaction: ButtonInteraction): Promise<void> {
    const parts   = interaction.customId.split(':');
    const action  = parts[1] as PickAction;
    const factionId = parts[2];
    const guildId = interaction.guildId!;

    await interaction.deferUpdate();

    if (action === 'removemembers') {
        const access = await getRemoveAccess(factionId, guildId, callerFrom(interaction));
        if (!access) {
            await interaction.editReply({
                flags:      MessageFlags.IsComponentsV2,
                components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'You do not have permission to remove members from this faction.' }] }],
            } as never);
            return;
        }
        const components = await buildRemoveMembersComponents(interaction.guild!, factionId, 0, access);
        await interaction.editReply({ flags: MessageFlags.IsComponentsV2, components: components ?? notFound } as never);
        return;
    }

    // viewroles / viewmembers: the picker stays up (ephemeral) so more factions can be posted; the chosen
    // view goes out as a public follow-up, replacing that faction's previous post in this channel.
    let payload: object;
    if (action === 'viewroles') {
        const view = await renderRoleView(factionId, guildId);
        if (!view) {
            await interaction.followUp({ flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2, components: notFound } as never);
            return;
        }
        payload = { flags: MessageFlags.IsComponentsV2, files: view.files, components: view.components };
    } else {
        const faction = await fetchFactionWithMembers(factionId);
        if (!faction || faction.guildId !== guildId) {
            await interaction.followUp({ flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2, components: notFound } as never);
            return;
        }
        payload = { flags: MessageFlags.IsComponentsV2, components: buildViewMembersComponents(faction, 0) };
    }

    const posted = await interaction.followUp(payload as never);
    await replacePublicPost(interaction.client, action, posted.channelId, factionId, posted.id);
}
