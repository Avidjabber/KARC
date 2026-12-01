import { colors } from '../../../core/colors.js';
import { isServerAdmin } from '../../../core/permissions.js';
import { db } from '../../../db/index.js';

export type BusinessCaller = Parameters<typeof isServerAdmin>[0] & { user: { id: string } };

/** Server admins, the owner, and employees holding a Can Manage Business role may edit a business and open or close it. */
export async function canManageBusiness(business: { id: string; ownerId: string }, caller: BusinessCaller): Promise<boolean> {
    if (isServerAdmin(caller) || business.ownerId === caller.user.id) return true;
    const manager = await db.businessEmployee.findFirst({
        where: { businessId: business.id, userId: caller.user.id, businessRole: { canManageBusiness: true } },
    });
    return !!manager;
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
