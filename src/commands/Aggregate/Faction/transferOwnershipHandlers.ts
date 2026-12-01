import { ButtonInteraction, MessageFlags } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { db } from '../../../db/index.js';

function parseCustomId(customId: string): { factionId: string; ownerId: string; targetUserId: string } | null {
    const parts = customId.split(':');
    if (parts.length !== 4) return null;
    const [, factionId, ownerId, targetUserId] = parts;
    if (!factionId || !ownerId || !targetUserId) return null;
    return { factionId, ownerId, targetUserId };
}

export async function handleFactionTransferAccept(interaction: ButtonInteraction): Promise<void> {
    const parsed = parseCustomId(interaction.customId);
    if (!parsed) return;
    const { factionId, ownerId, targetUserId } = parsed;

    if (interaction.user.id !== targetUserId) {
        await interaction.reply({
            flags:      MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'This request is not for you.' }] }],
        } as never);
        return;
    }

    const faction = await db.faction.findUnique({ where: { id: factionId } });

    if (!faction) {
        await interaction.update({
            flags:      MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'This faction no longer exists.' }] }],
        } as never);
        return;
    }

    if (faction.ownerId !== ownerId) {
        await interaction.update({
            flags:      MessageFlags.IsComponentsV2,
            components: [{ type: 17, components: [{ type: 10, content: '*This transfer request is no longer valid.*' }] }],
        } as never);
        return;
    }

    await db.faction.update({
        where: { id: factionId },
        data:  { ownerId: targetUserId },
    });

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: [{
            type:         17,
            accent_color: colors.success,
            components:   [{ type: 10, content: `## Ownership Transferred\n<@${targetUserId}> has accepted ownership of **${faction.name}** (\`${faction.codeName}\`).` }],
        }],
    } as never);
}

export async function handleFactionTransferReject(interaction: ButtonInteraction): Promise<void> {
    const parsed = parseCustomId(interaction.customId);
    if (!parsed) return;
    const { factionId, ownerId, targetUserId } = parsed;

    if (interaction.user.id !== targetUserId) {
        await interaction.reply({
            flags:      MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'This request is not for you.' }] }],
        } as never);
        return;
    }

    const faction = await db.faction.findUnique({ where: { id: factionId } });
    const name  = faction ? `**${faction.name}** (\`${faction.codeName}\`)` : 'the faction';

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: [{
            type:         17,
            accent_color: colors.error,
            components:   [{ type: 10, content: `<@${targetUserId}> declined the ownership transfer of ${name} from <@${ownerId}>.` }],
        }],
    } as never);
}
