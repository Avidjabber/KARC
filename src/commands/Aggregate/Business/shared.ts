import { colors } from '../../../core/colors.js';
import { FILTER_MESSAGES, validateBio } from '../../../core/contentFilter.js';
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

// Services — a short summary of what the business provides.
export const SERVICES_MAX_CHARS = 300;

/** Validates a services summary: the cleaned text (null when left blank), or an error message for the user. */
export function parseServices(raw: string): { value: string | null } | { error: string } {
    const result = validateBio(raw);
    if (!result.valid) return { error: `**Services** ${FILTER_MESSAGES[result.reason]}` };
    if (!result.value) return { value: null };

    // The form also caps input at this length; re-checked since trimming and filtering happen here.
    if (result.value.length > SERVICES_MAX_CHARS) return { error: `**Services** must be ${SERVICES_MAX_CHARS} characters or fewer (it has ${result.value.length}).` };

    return { value: result.value };
}

/** Looks up a business by code name — code names are unique per server. */
export function findBusinessByCode(codeName: string, guildId: string) {
    return db.business.findUnique({ where: { guildId_codeName: { guildId, codeName: codeName.trim().toLowerCase() } } });
}
