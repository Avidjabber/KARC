import { colors } from '../../../core/colors.js';
import { Caller, getGroupAccess } from '../../../core/groups/access.js';
import { businessAdapter, Group } from '../../../core/groups/adapter.js';
import { db } from '../../../db/index.js';

/** Full access to the business (Administrator, owner, or a Can Manage Business rank) is needed to edit it or open/close it. */
export async function canManageBusiness(business: Group, caller: Caller): Promise<boolean> {
    return (await getGroupAccess(businessAdapter, business, caller))?.full === true;
}

export const NO_MANAGE_PERMISSION = 'Only the business owner or employees with Can Manage Business can do this.';

export function statusLabel(isOpen: boolean): string {
    return isOpen ? '🟢 Open' : '🔴 Closed';
}

export function errorComponents(content: string): unknown[] {
    return [{ type: 17, accent_color: colors.error, components: [{ type: 10, content }] }];
}

/** Looks up a business by code name — code names are unique per server. */
export function findBusinessByCode(codeName: string, guildId: string) {
    return db.business.findUnique({ where: { guildId_codeName: { guildId, codeName: codeName.trim().toLowerCase() } } });
}
