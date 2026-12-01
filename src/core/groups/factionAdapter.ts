import { db } from '../../db/index.js';
import type { GroupAdapter, MembershipDetail, Rank, RankInput } from './adapter.js';

// Maps the Faction / FactionRole / FactionRoleProgression / FactionRoleMember tables onto the shared group types.

type FactionRoleRow = {
    id: string; factionId: string; name: string; subName: string | null; position: number; color: string | null;
    discordRoleId: string | null; canManageFaction: boolean; canManageAssignments: boolean;
};

function fromFactionRole(r: FactionRoleRow): Rank {
    return {
        id: r.id, groupId: r.factionId, name: r.name, subName: r.subName, position: r.position, color: r.color,
        discordRoleId: r.discordRoleId, canManageGroup: r.canManageFaction, canManageMembers: r.canManageAssignments,
    };
}

function toFactionRole(data: Partial<RankInput>) {
    return {
        name:                 data.name,
        subName:              data.subName,
        position:             data.position,
        color:                data.color,
        discordRoleId:        data.discordRoleId,
        canManageFaction:     data.canManageGroup,
        canManageAssignments: data.canManageMembers,
    };
}

const factionMemberInclude = { factionRole: true, faction: { select: { name: true } }, character: { select: { name: true } } } as const;

function fromFactionMember(m: {
    id: string; factionId: string; factionRoleId: string; characterId: string; userId: string; assignedAt: Date;
    factionRole: FactionRoleRow; faction: { name: string }; character: { name: string };
}): MembershipDetail {
    return {
        id: m.id, groupId: m.factionId, rankId: m.factionRoleId, characterId: m.characterId, userId: m.userId, assignedAt: m.assignedAt,
        characterName: m.character.name, groupName: m.faction.name, rank: fromFactionRole(m.factionRole),
    };
}

export const factionAdapter: GroupAdapter = {
    kind: 'faction', noun: 'faction', Noun: 'Faction', memberNoun: 'member',
    manageLabel: 'Can Manage Faction', membersLabel: 'Can Manage Assignments',

    getGroup: id => db.faction.findUnique({ where: { id } }),
    findGroupByCode: (guildId, codeName) => db.faction.findUnique({ where: { guildId_codeName: { guildId, codeName: codeName.trim().toLowerCase() } } }),
    listGroups: guildId => db.faction.findMany({ where: { guildId }, orderBy: { name: 'asc' } }),
    setGroupDiscordRole: async (id, discordRoleId) => { await db.faction.update({ where: { id }, data: { discordRoleId } }); },
    setOwner: async (id, ownerId) => { await db.faction.update({ where: { id }, data: { ownerId } }); },
    deleteGroup: async id => { await db.faction.delete({ where: { id } }); },

    getRank: async id => {
        const r = await db.factionRole.findUnique({ where: { id } });
        return r && fromFactionRole(r);
    },
    listRanks: async groupId => {
        const rows = await db.factionRole.findMany({
            where:   { factionId: groupId },
            orderBy: [{ position: 'desc' }, { name: 'asc' }],
            include: {
                progressionsFrom: { select: { toRoleId: true } },
                progressionsTo:   { select: { fromRoleId: true } },
                members:          { select: { userId: true } },
            },
        });
        return rows.map(r => ({
            ...fromFactionRole(r),
            leadsTo:     r.progressionsFrom.map(p => p.toRoleId),
            reachedFrom: r.progressionsTo.map(p => p.fromRoleId),
            memberIds:   r.members.map(m => m.userId),
        }));
    },
    createRank: async d => fromFactionRole(await db.factionRole.create({
        data: {
            factionId: d.groupId, name: d.name, subName: d.subName, position: d.position, color: d.color,
            discordRoleId: d.discordRoleId, canManageFaction: d.canManageGroup, canManageAssignments: d.canManageMembers,
        },
    })),
    updateRank: async (id, data) => { await db.factionRole.update({ where: { id }, data: toFactionRole(data) }); },
    deleteRank: async id => { await db.factionRole.delete({ where: { id } }); },
    setProgression: async (fromRoleId, toRoleId, linked) => {
        if (linked) await db.factionRoleProgression.upsert({ where: { fromRoleId_toRoleId: { fromRoleId, toRoleId } }, update: {}, create: { fromRoleId, toRoleId } });
        else        await db.factionRoleProgression.deleteMany({ where: { fromRoleId, toRoleId } });
    },

    getMembership: async id => {
        const m = await db.factionRoleMember.findUnique({ where: { id }, include: factionMemberInclude });
        return m && fromFactionMember(m);
    },
    findMembership: async (groupId, characterId) => {
        const m = await db.factionRoleMember.findUnique({ where: { factionId_characterId: { factionId: groupId, characterId } }, include: factionMemberInclude });
        return m && fromFactionMember(m);
    },
    listUserMemberships: async (guildId, userId) => {
        const rows = await db.factionRoleMember.findMany({
            where:   { userId, faction: { guildId } },
            include: factionMemberInclude,
            orderBy: [{ character: { name: 'asc' } }, { faction: { name: 'asc' } }],
        });
        return rows.map(fromFactionMember);
    },
    listUserRanks: async (groupId, userId) => {
        const rows = await db.factionRoleMember.findMany({ where: { factionId: groupId, userId }, include: { factionRole: true } });
        return rows.map(m => fromFactionRole(m.factionRole));
    },
    listGroupMemberships: async groupId => {
        const rows = await db.factionRoleMember.findMany({ where: { factionId: groupId } });
        return rows.map(m => ({ id: m.id, groupId: m.factionId, rankId: m.factionRoleId, characterId: m.characterId, userId: m.userId, assignedAt: m.assignedAt }));
    },
    listGroupMembers: async groupId => {
        const rows = await db.factionRoleMember.findMany({
            where:   { factionId: groupId },
            include: factionMemberInclude,
            orderBy: [{ factionRole: { position: 'desc' } }, { character: { name: 'asc' } }, { id: 'asc' }],
        });
        return rows.map(fromFactionMember);
    },
    createMembership: async (groupId, rankId, characterId, userId) => {
        await db.factionRoleMember.create({ data: { factionId: groupId, factionRoleId: rankId, characterId, userId } });
    },
    moveMembership: async (id, rankId) => { await db.factionRoleMember.update({ where: { id }, data: { factionRoleId: rankId } }); },
    deleteMemberships: async ids => { await db.factionRoleMember.deleteMany({ where: { id: { in: ids } } }); },
};

