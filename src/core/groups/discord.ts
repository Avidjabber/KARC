import { ColorResolvable, Guild } from 'discord.js';

/** Finds a Discord role by exact name, or creates it. `linked` is true when an existing role was reused. */
export async function findOrCreateRole(guild: Guild, name: string, color: string | null, reason: string): Promise<{ id: string; linked: boolean }> {
    await guild.roles.fetch();
    const existing = guild.roles.cache.find(r => r.name === name);
    if (existing) return { id: existing.id, linked: true };

    const created = await guild.roles.create({ name, color: (color ?? 'Default') as ColorResolvable, reason });
    return { id: created.id, linked: false };
}

/** Adds Discord roles to a member. Best-effort — returns false (and logs) if it failed, e.g. missing Manage Roles. */
export async function addRoles(guild: Guild, userId: string, roleIds: Array<string | null>, reason: string): Promise<boolean> {
    const ids = [...new Set(roleIds.filter((id): id is string => !!id))];
    if (ids.length === 0) return true;
    try {
        const member = await guild.members.fetch(userId);
        await member.roles.add(ids, reason);
        return true;
    } catch (err) {
        console.error('[addRoles] Discord role add failed:', err);
        return false;
    }
}

/**
 * Renames a faction's or business's Discord tag after its display name changed. `noun` is "faction" or "business".
 * Returns a warning to show the user, or null when the rename worked (or there was nothing to rename).
 */
export async function renameTagRole(guild: Guild, roleId: string | null, oldName: string, newName: string, noun: string): Promise<string | null> {
    if (!roleId || newName === oldName) return null;
    try {
        const role = await guild.roles.fetch(roleId);
        if (!role) return `The ${noun} was updated, but its linked Discord ${noun} tag no longer exists — an Administrator can run \`/admin sync\` to recreate it.`;
        await role.edit({ name: newName, reason: `KARC: ${noun} renamed from "${oldName}"` });
        return null;
    } catch (err) {
        console.error('[renameTagRole] Discord role rename failed:', err);
        return `The ${noun} was updated, but the Discord ${noun} tag could not be renamed. Make sure the bot has Manage Roles permission.`;
    }
}
