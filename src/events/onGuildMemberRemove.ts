import { ContainerBuilder, GuildMember, MessageFlags, PartialGuildMember, TextDisplayBuilder } from 'discord.js';
import { colors } from '../core/colors.js';
import { db } from '../db/index.js';

/**
 * Notify-only cleanup hook: when a member leaves, nothing in the database or on Discord is
 * touched automatically. If they still held a role in any faction, each affected faction's owner
 * gets a DM summarizing what they held, so the owner can decide whether to run
 * `/faction removemembers` or `/character purge`.
 */
export default async function onGuildMemberRemove(member: GuildMember | PartialGuildMember): Promise<void> {
    try {
        const guildId = member.guild.id;
        const userId  = member.id;

        const characters = await db.character.findMany({
            where:   { guildId, userId },
            orderBy: { name: 'asc' },
            include: {
                factionMemberships: {
                    include: {
                        faction:     { select: { id: true, name: true, ownerId: true } },
                        factionRole: { select: { name: true } },
                    },
                },
            },
        });

        // Group affected characters by the owner of each faction they held a role in, so an
        // owner with multiple factions (or multiple characters in the same faction) gets one DM.
        const byOwner = new Map<string, Map<string, { factionName: string; entries: string[] }>>();
        for (const character of characters) {
            for (const m of character.factionMemberships) {
                if (m.faction.ownerId === userId) continue; // the departing member owns this faction themselves

                const ownerFactions = byOwner.get(m.faction.ownerId) ?? new Map();
                const entry = ownerFactions.get(m.faction.id) ?? { factionName: m.faction.name, entries: [] };
                entry.entries.push(`${character.name} — ${m.factionRole.name}`);
                ownerFactions.set(m.faction.id, entry);
                byOwner.set(m.faction.ownerId, ownerFactions);
            }
        }

        for (const [ownerId, factions] of byOwner) {
            const lines = [...factions.values()]
                .map(g => `**${g.factionName}**\n${g.entries.map(e => `- ${e}`).join('\n')}`)
                .join('\n\n');

            const container = new ContainerBuilder()
                .setAccentColor(colors.warning)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(
                        `**${member.user.tag}** just left **${member.guild.name}** while still holding a role in your faction(s):\n\n${lines}\n\n`
                        + `-# Nothing has been changed. Run \`/faction removemembers\` or \`/character purge\` if you want to clean this up.`,
                    ),
                );

            try {
                const owner = await member.client.users.fetch(ownerId);
                await owner.send({ flags: MessageFlags.IsComponentsV2, components: [container] } as never);
            } catch (err) {
                console.error(`[onGuildMemberRemove] Failed to DM faction owner ${ownerId}:`, err);
            }
        }
    } catch (err) {
        console.error('[onGuildMemberRemove] Failed to process member leave:', err);
    }
}
