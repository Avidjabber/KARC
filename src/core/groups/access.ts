import { isServerAdmin } from '../permissions.js';
import { Group, GroupAdapter } from './adapter.js';

export type Caller = Parameters<typeof isServerAdmin>[0] & { user: { id: string }; guildId: string | null };

/**
 * What the caller may do in a group:
 *  - full    — Administrators, the owner, and holders of a Can Manage Faction / Can Manage Business rank:
 *              define ranks and progressions, and assign/promote/demote/remove at any rank.
 *  - limited — holders of a Can Manage Assignments / Can Manage Employees rank: assign/promote/demote/remove,
 *              but only at ranks strictly below `maxRank`, their highest such rank.
 * Null if neither.
 */
export type GroupAccess = { full: true } | { full: false; maxRank: number };

export async function getGroupAccess(adapter: GroupAdapter, group: Group, caller: Caller): Promise<GroupAccess | null> {
    if (isServerAdmin(caller) || group.ownerId === caller.user.id) return { full: true };

    const ranks = await adapter.listUserRanks(group.id, caller.user.id);
    if (ranks.some(r => r.canManageGroup)) return { full: true };

    const managing = ranks.filter(r => r.canManageMembers);
    return managing.length > 0 ? { full: false, maxRank: Math.max(...managing.map(r => r.position)) } : null;
}

/** True if the access covers a rank at this position. */
export function reaches(access: GroupAccess, position: number): boolean {
    return access.full || position < access.maxRank;
}

/** The group and the caller's access to it — null if it's gone, in another server, or the caller has no access (or only limited access when `fullOnly`). */
export async function loadGroupAccess(adapter: GroupAdapter, groupId: string, caller: Caller, fullOnly = false): Promise<{ group: Group; access: GroupAccess } | null> {
    const group = await adapter.getGroup(groupId);
    if (!group || group.guildId !== caller.guildId) return null;
    const access = await getGroupAccess(adapter, group, caller);
    if (!access || (fullOnly && !access.full)) return null;
    return { group, access };
}

/** Every group of this kind in the server the caller has access to (full access only when `fullOnly`). */
export async function listAccessibleGroups(adapter: GroupAdapter, caller: Caller, fullOnly = false): Promise<Array<Group & { access: GroupAccess }>> {
    const groups = await adapter.listGroups(caller.guildId!);
    const result: Array<Group & { access: GroupAccess }> = [];
    for (const group of groups) {
        const access = await getGroupAccess(adapter, group, caller);
        if (access && (!fullOnly || access.full)) result.push({ ...group, access });
    }
    return result;
}
