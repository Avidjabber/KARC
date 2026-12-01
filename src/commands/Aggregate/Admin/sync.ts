import { ChatInputCommandInteraction, Guild, MessageFlags } from 'discord.js';
import { businessAdapter, factionAdapter, GroupAdapter } from '../../../core/groups/adapter.js';
import { syncLookupTags } from '../../../core/lookupRoleSync.js';
import { splitIntoChunks } from '../../../core/text.js';
import { db } from '../../../db/index.js';

function discordHexOf(color: number): string | null {
    return color === 0 ? null : `#${color.toString(16).padStart(6, '0')}`.toLowerCase();
}

function hexToNumber(hex: string | null): number {
    return hex ? parseInt(hex.replace('#', ''), 16) : 0;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Discord is the source of truth for ranks: a rank's name and color follow its Discord role, and memberships
 * whose owner no longer holds the role are dropped. Each group's own tag is then applied to exactly the
 * members holding one of its ranks, creating the tag if the group has none.
 */
async function syncGroups(guild: Guild, adapter: GroupAdapter, lines: string[]): Promise<{ groups: number; ranks: number }> {
    const groups = await adapter.listGroups(guild.id);
    let ranksChecked = 0;

    for (const group of groups) {
        let tagId = group.discordRoleId;
        if (!tagId) {
            try {
                tagId = guild.roles.cache.find(r => r.name === group.name)?.id
                    ?? (await guild.roles.create({ name: group.name, reason: `KARC: ${adapter.noun} tag created for "${group.name}"` })).id;
                await adapter.setGroupDiscordRole(group.id, tagId);
                lines.push(`**${group.name}** _(${adapter.noun} tag)_\n-# Linked a Discord role as this ${adapter.noun}'s tag.`);
            } catch (err) {
                console.error('[sync] group tag creation failed:', err);
                lines.push(`⚠️ **${group.name}** — could not set up a Discord ${adapter.noun} tag.`);
            }
        }

        const ranks       = await adapter.listRanks(group.id);
        const memberships = await adapter.listGroupMemberships(group.id);
        const tagHolders  = new Set<string>();

        for (const rank of ranks) {
            if (!rank.discordRoleId) continue;
            ranksChecked++;

            const discordRole = guild.roles.cache.get(rank.discordRoleId);
            if (!discordRole) {
                lines.push(`⚠️ **${rank.name}** (${group.name}) — linked Discord role no longer exists.`);
                continue;
            }

            const changes: string[] = [];
            const discordHex = discordHexOf(discordRole.color);
            if (discordRole.name !== rank.name)               changes.push(`name: **${rank.name}** → **${discordRole.name}**`);
            if (discordRole.color !== hexToNumber(rank.color)) changes.push(`color: ${rank.color ?? '_default_'} → ${discordHex ?? '_default_'}`);
            if (changes.length > 0) await adapter.updateRank(rank.id, { name: discordRole.name, color: discordHex });

            const holders = new Set(discordRole.members.map(m => m.id));
            for (const id of holders) tagHolders.add(id);

            const rankMembers = memberships.filter(m => m.rankId === rank.id);
            const stale       = rankMembers.filter(m => !holders.has(m.userId));
            if (stale.length > 0) await adapter.deleteMemberships(stale.map(m => m.id));

            const withoutCharacter = [...holders].filter(id => !rankMembers.some(m => m.userId === id));

            if (changes.length > 0 || stale.length > 0 || withoutCharacter.length > 0) {
                const parts = [`**${rank.name}** (${group.name})`];
                if (changes.length > 0)          parts.push(`-# Updated — ${changes.join(', ')}`);
                if (stale.length > 0)            parts.push(`-# Removed ${plural(stale.length, adapter.memberNoun)} no longer holding the Discord role.`);
                if (withoutCharacter.length > 0) parts.push(`-# No character set up: ${withoutCharacter.map(id => `<@${id}>`).join(', ')}`);
                lines.push(parts.join('\n'));
            }
        }

        const tag = tagId ? guild.roles.cache.get(tagId) : undefined;
        if (tagId && !tag) {
            lines.push(`⚠️ **${group.name}** (${adapter.noun} tag) — linked Discord role no longer exists.`);
        } else if (tag) {
            const current  = new Set(tag.members.map(m => m.id));
            const toAdd    = [...tagHolders].filter(id => !current.has(id));
            const toRemove = [...current].filter(id => !tagHolders.has(id));

            for (const id of toAdd) {
                await guild.members.fetch(id).then(m => m.roles.add(tag.id, `KARC: sync — holds a rank in ${group.name}`)).catch(err => console.error('[sync] tag add failed:', err));
            }
            for (const id of toRemove) {
                await guild.members.fetch(id).then(m => m.roles.remove(tag.id, `KARC: sync — no longer holds a rank in ${group.name}`)).catch(err => console.error('[sync] tag remove failed:', err));
            }

            if (toAdd.length > 0 || toRemove.length > 0) {
                const parts = [`**${group.name}** _(${adapter.noun} tag)_`];
                if (toAdd.length > 0)    parts.push(`-# Applied to ${plural(toAdd.length, 'member')} holding a rank without the tag.`);
                if (toRemove.length > 0) parts.push(`-# Removed from ${plural(toRemove.length, 'member')} no longer holding any rank.`);
                lines.push(parts.join('\n'));
            }
        }
    }

    return { groups: groups.length, ranks: ranksChecked };
}

/** Career / Residence tags — one Discord role per value, held by every user with a character carrying it. */
async function syncLookups(guild: Guild, lines: string[]): Promise<void> {
    const guildId = guild.id;

    const careers       = await db.career.findMany({ orderBy: { value: 'asc' } });
    const careerRoles   = await db.careerRole.findMany({ where: { guildId } });
    const careerHolders = new Map<string, Set<string>>();
    for (const c of await db.character.findMany({ where: { guildId, careerId: { not: null } }, select: { userId: true, careerId: true } })) {
        if (!careerHolders.has(c.careerId!)) careerHolders.set(c.careerId!, new Set());
        careerHolders.get(c.careerId!)!.add(c.userId);
    }
    lines.push(...await syncLookupTags(
        guild, 'Career', careers, new Map(careerRoles.map(r => [r.careerId, r.discordRoleId])), careerHolders,
        (careerId, discordRoleId) => db.careerRole.upsert({
            where:  { guildId_careerId: { guildId, careerId } },
            update: { discordRoleId },
            create: { guildId, careerId, discordRoleId },
        }).then(() => undefined),
    ));

    const residences       = await db.residence.findMany({ orderBy: { value: 'asc' } });
    const residenceRoles   = await db.residenceRole.findMany({ where: { guildId } });
    const residenceHolders = new Map<string, Set<string>>();
    for (const c of await db.character.findMany({ where: { guildId, residenceId: { not: null } }, select: { userId: true, residenceId: true } })) {
        if (!residenceHolders.has(c.residenceId!)) residenceHolders.set(c.residenceId!, new Set());
        residenceHolders.get(c.residenceId!)!.add(c.userId);
    }
    lines.push(...await syncLookupTags(
        guild, 'Residence', residences, new Map(residenceRoles.map(r => [r.residenceId, r.discordRoleId])), residenceHolders,
        (residenceId, discordRoleId) => db.residenceRole.upsert({
            where:  { guildId_residenceId: { guildId, residenceId } },
            update: { discordRoleId },
            create: { guildId, residenceId, discordRoleId },
        }).then(() => undefined),
    ));
}

/** /admin sync — Administrator access is checked by the /admin command before this runs. */
export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const guild = interaction.guild!;
    await guild.members.fetch().catch(() => null);
    await guild.roles.fetch().catch(() => null);

    const lines: string[] = [];
    const factions   = await syncGroups(guild, factionAdapter, lines);
    const businesses = await syncGroups(guild, businessAdapter, lines);
    await syncLookups(guild, lines);

    const summary = `Checked ${plural(factions.ranks + businesses.ranks, 'rank')} across ${plural(factions.groups, 'faction')} and ${businesses.groups} ${businesses.groups === 1 ? 'business' : 'businesses'}, plus career and residence tags.`;
    if (lines.length === 0) lines.push('Everything is already in sync.');

    await interaction.editReply({
        flags:      MessageFlags.IsComponentsV2,
        components: [{
            type:       17,
            components: [
                { type: 10, content: `## Sync\n-# ${summary}` },
                { type: 14, divider: true },
                ...splitIntoChunks(lines).map(chunk => ({ type: 10, content: chunk })),
            ],
        }],
    } as never);
}
