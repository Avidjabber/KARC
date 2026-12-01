import { ContainerBuilder, GuildMember, MessageFlags, PartialGuildMember, TextDisplayBuilder } from 'discord.js';
import { colors } from '../core/colors.js';
import { businessAdapter, factionAdapter, Group } from '../core/groups/adapter.js';

/**
 * Notify-only cleanup hook: when a member leaves, nothing in the database or on Discord is
 * touched automatically. If they still held a rank in any faction or business, each affected
 * owner gets one DM summarizing what they held, so the owner can decide whether to run
 * `/faction removemembers`, `/business removeemployees`, or `/character purge`.
 */
export default async function onGuildMemberRemove(member: GuildMember | PartialGuildMember): Promise<void> {
    try {
        const guildId = member.guild.id;
        const userId  = member.id;

        // ownerId → "<kind>:<groupId>" → that group's affected characters, so an owner with several groups
        // (or several of the member's characters in one group) gets a single DM.
        const byOwner = new Map<string, Map<string, { label: string; entries: string[] }>>();

        for (const adapter of [factionAdapter, businessAdapter]) {
            const memberships = await adapter.listUserMemberships(guildId, userId);
            const groups      = new Map<string, Group | null>();

            for (const m of memberships) {
                if (!groups.has(m.groupId)) groups.set(m.groupId, await adapter.getGroup(m.groupId));
                const group = groups.get(m.groupId);
                if (!group || group.ownerId === userId) continue; // the departing member owns it themselves

                const ownerGroups = byOwner.get(group.ownerId) ?? new Map();
                const key         = `${adapter.kind}:${group.id}`;
                const entry       = ownerGroups.get(key) ?? { label: `**${group.name}** _(${adapter.noun})_`, entries: [] };
                entry.entries.push(`${m.characterName} — ${m.rank.name}`);
                ownerGroups.set(key, entry);
                byOwner.set(group.ownerId, ownerGroups);
            }
        }

        for (const [ownerId, groups] of byOwner) {
            const lines = [...groups.values()]
                .map(g => `${g.label}\n${g.entries.map(e => `- ${e}`).join('\n')}`)
                .join('\n\n');

            const container = new ContainerBuilder()
                .setAccentColor(colors.warning)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(
                        `**${member.user.tag}** just left **${member.guild.name}** while still holding a rank in your faction(s) or business(es):\n\n${lines}\n\n`
                        + '-# Nothing has been changed. Run `/faction removemembers`, `/business removeemployees`, or `/character purge` if you want to clean this up.',
                    ),
                );

            try {
                const owner = await member.client.users.fetch(ownerId);
                await owner.send({ flags: MessageFlags.IsComponentsV2, components: [container] } as never);
            } catch (err) {
                console.error(`[onGuildMemberRemove] Failed to DM owner ${ownerId}:`, err);
            }
        }
    } catch (err) {
        console.error('[onGuildMemberRemove] Failed to process member leave:', err);
    }
}
