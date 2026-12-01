import { ButtonInteraction, MessageFlags } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { removeUnheldDiscordRoles } from '../../../core/discordRoleCleanup.js';
import { db } from '../../../db/index.js';
import { buildRemoveMemberConfirmation, buildRemoveMembersComponents, callerFrom, canRemoveAtRank, getRemoveAccess } from './removeMembers.js';

async function showResult(interaction: ButtonInteraction, content: string, accentColor?: number): Promise<void> {
    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: [{ type: 17, accent_color: accentColor, components: [{ type: 10, content }] }],
    } as never);
}

// customId: faction_removemembers_page:<factionId>:<page>
export async function handleRemoveMembersPage(interaction: ButtonInteraction): Promise<void> {
    const [, factionId, pageStr] = interaction.customId.split(':');
    const guildId = interaction.guildId!;

    // Re-checked on every click in case permissions changed since the command ran
    const access = await getRemoveAccess(factionId, guildId, callerFrom(interaction));
    if (!access) {
        await showResult(interaction, 'You no longer have permission to do this.', colors.error);
        return;
    }

    const components = await buildRemoveMembersComponents(interaction.guild!, factionId, parseInt(pageStr ?? '0', 10), access);
    if (!components) {
        await showResult(interaction, 'This faction no longer exists.', colors.error);
        return;
    }
    await interaction.update({ flags: MessageFlags.IsComponentsV2, components } as never);
}

function fetchMember(memberId: string) {
    return db.factionRoleMember.findUnique({
        where:   { id: memberId },
        include: { faction: true, factionRole: true, character: { select: { name: true } } },
    });
}

/** True if the caller may remove this member right now — faction access plus, for Can Manage Assignments, the rank check. */
async function mayRemove(
    interaction: ButtonInteraction,
    member: { factionId: string; factionRole: { position: number } },
): Promise<boolean> {
    const access = await getRemoveAccess(member.factionId, interaction.guildId!, callerFrom(interaction));
    return !!access && canRemoveAtRank(access, member.factionRole.position);
}

// customId: faction_removemembers_remove:<memberId>
export async function handleRemoveMembersRemove(interaction: ButtonInteraction): Promise<void> {
    const memberId = interaction.customId.slice('faction_removemembers_remove:'.length);
    const guildId  = interaction.guildId!;

    const member = await fetchMember(memberId);
    if (!member || member.faction.guildId !== guildId) {
        await showResult(interaction, 'That character is no longer in this faction.', colors.error);
        return;
    }

    if (!await mayRemove(interaction, member)) {
        await showResult(interaction, 'You no longer have permission to do this.', colors.error);
        return;
    }

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: [buildRemoveMemberConfirmation(member)],
    } as never);
}

// customId: faction_removemembers_confirm:<memberId>
export async function handleRemoveMembersConfirm(interaction: ButtonInteraction): Promise<void> {
    const memberId = interaction.customId.slice('faction_removemembers_confirm:'.length);
    const guildId  = interaction.guildId!;

    const member = await fetchMember(memberId);
    if (!member || member.faction.guildId !== guildId) {
        await showResult(interaction, 'That character is no longer in this faction.', colors.error);
        return;
    }

    if (!await mayRemove(interaction, member)) {
        await showResult(interaction, 'You no longer have permission to do this.', colors.error);
        return;
    }

    const { faction, factionRole } = member;

    await db.factionRoleMember.delete({ where: { id: memberId } });

    // The owner may have other characters in this faction — only drop Discord roles none of them still hold.
    await removeUnheldDiscordRoles(
        interaction.guild!, member.userId,
        [factionRole.discordRoleId, faction.discordRoleId],
        `KARC: ${member.character.name} removed from ${faction.name}`,
    );

    await showResult(
        interaction,
        `**${member.character.name}** (owned by <@${member.userId}>) has been removed from **${factionRole.name}** in **${faction.name}**.`,
        colors.success,
    );
}

export async function handleRemoveMembersCancel(interaction: ButtonInteraction): Promise<void> {
    await showResult(interaction, 'Cancelled.');
}
