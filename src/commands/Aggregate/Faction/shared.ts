import { db } from '../../../db/index.js';

/** Looks up a faction by code name — code names are unique per server. */
export function findFactionByCode(codeName: string, guildId: string) {
    return db.faction.findUnique({ where: { guildId_codeName: { guildId, codeName: codeName.trim().toLowerCase() } } });
}
