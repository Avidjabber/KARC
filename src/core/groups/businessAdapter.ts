import { db } from '../../db/index.js';
import type { GroupAdapter, MembershipDetail, Rank, RankInput } from './adapter.js';

// Maps the Business / BusinessRole / BusinessRoleProgression / BusinessEmployee tables onto the shared group types.

type BusinessRoleRow = {
    id: string; businessId: string; name: string; subName: string | null; position: number; color: string | null;
    discordRoleId: string | null; canManageBusiness: boolean; canManageEmployees: boolean;
};

function fromBusinessRole(r: BusinessRoleRow): Rank {
    return {
        id: r.id, groupId: r.businessId, name: r.name, subName: r.subName, position: r.position, color: r.color,
        discordRoleId: r.discordRoleId, canManageGroup: r.canManageBusiness, canManageMembers: r.canManageEmployees,
    };
}

function toBusinessRole(data: Partial<RankInput>) {
    return {
        name:               data.name,
        subName:            data.subName,
        position:           data.position,
        color:              data.color,
        discordRoleId:      data.discordRoleId,
        canManageBusiness:  data.canManageGroup,
        canManageEmployees: data.canManageMembers,
    };
}

const businessEmployeeInclude = { businessRole: true, business: { select: { name: true } }, character: { select: { name: true } } } as const;

function fromBusinessEmployee(e: {
    id: string; businessId: string; businessRoleId: string; characterId: string; userId: string; assignedAt: Date;
    businessRole: BusinessRoleRow; business: { name: string }; character: { name: string };
}): MembershipDetail {
    return {
        id: e.id, groupId: e.businessId, rankId: e.businessRoleId, characterId: e.characterId, userId: e.userId, assignedAt: e.assignedAt,
        characterName: e.character.name, groupName: e.business.name, rank: fromBusinessRole(e.businessRole),
    };
}

export const businessAdapter: GroupAdapter = {
    kind: 'business', noun: 'business', Noun: 'Business', memberNoun: 'employee',
    manageLabel: 'Can Manage Business', membersLabel: 'Can Manage Employees',

    getGroup: id => db.business.findUnique({ where: { id } }),
    findGroupByCode: (guildId, codeName) => db.business.findUnique({ where: { guildId_codeName: { guildId, codeName: codeName.trim().toLowerCase() } } }),
    listGroups: guildId => db.business.findMany({ where: { guildId }, orderBy: { name: 'asc' } }),
    setGroupDiscordRole: async (id, discordRoleId) => { await db.business.update({ where: { id }, data: { discordRoleId } }); },
    setOwner: async (id, ownerId) => { await db.business.update({ where: { id }, data: { ownerId } }); },
    deleteGroup: async id => { await db.business.delete({ where: { id } }); },

    getRank: async id => {
        const r = await db.businessRole.findUnique({ where: { id } });
        return r && fromBusinessRole(r);
    },
    listRanks: async groupId => {
        const rows = await db.businessRole.findMany({
            where:   { businessId: groupId },
            orderBy: [{ position: 'desc' }, { name: 'asc' }],
            include: {
                progressionsFrom: { select: { toRoleId: true } },
                progressionsTo:   { select: { fromRoleId: true } },
                employees:        { select: { userId: true } },
            },
        });
        return rows.map(r => ({
            ...fromBusinessRole(r),
            leadsTo:     r.progressionsFrom.map(p => p.toRoleId),
            reachedFrom: r.progressionsTo.map(p => p.fromRoleId),
            memberIds:   r.employees.map(e => e.userId),
        }));
    },
    createRank: async d => fromBusinessRole(await db.businessRole.create({
        data: {
            businessId: d.groupId, name: d.name, subName: d.subName, position: d.position, color: d.color,
            discordRoleId: d.discordRoleId, canManageBusiness: d.canManageGroup, canManageEmployees: d.canManageMembers,
        },
    })),
    updateRank: async (id, data) => { await db.businessRole.update({ where: { id }, data: toBusinessRole(data) }); },
    deleteRank: async id => { await db.businessRole.delete({ where: { id } }); },
    setProgression: async (fromRoleId, toRoleId, linked) => {
        if (linked) await db.businessRoleProgression.upsert({ where: { fromRoleId_toRoleId: { fromRoleId, toRoleId } }, update: {}, create: { fromRoleId, toRoleId } });
        else        await db.businessRoleProgression.deleteMany({ where: { fromRoleId, toRoleId } });
    },

    getMembership: async id => {
        const e = await db.businessEmployee.findUnique({ where: { id }, include: businessEmployeeInclude });
        return e && fromBusinessEmployee(e);
    },
    findMembership: async (groupId, characterId) => {
        const e = await db.businessEmployee.findUnique({ where: { businessId_characterId: { businessId: groupId, characterId } }, include: businessEmployeeInclude });
        return e && fromBusinessEmployee(e);
    },
    listUserMemberships: async (guildId, userId) => {
        const rows = await db.businessEmployee.findMany({
            where:   { userId, business: { guildId } },
            include: businessEmployeeInclude,
            orderBy: [{ character: { name: 'asc' } }, { business: { name: 'asc' } }],
        });
        return rows.map(fromBusinessEmployee);
    },
    listUserRanks: async (groupId, userId) => {
        const rows = await db.businessEmployee.findMany({ where: { businessId: groupId, userId }, include: { businessRole: true } });
        return rows.map(e => fromBusinessRole(e.businessRole));
    },
    listGroupMemberships: async groupId => {
        const rows = await db.businessEmployee.findMany({ where: { businessId: groupId } });
        return rows.map(e => ({ id: e.id, groupId: e.businessId, rankId: e.businessRoleId, characterId: e.characterId, userId: e.userId, assignedAt: e.assignedAt }));
    },
    listGroupMembers: async groupId => {
        const rows = await db.businessEmployee.findMany({
            where:   { businessId: groupId },
            include: businessEmployeeInclude,
            orderBy: [{ businessRole: { position: 'desc' } }, { character: { name: 'asc' } }, { id: 'asc' }],
        });
        return rows.map(fromBusinessEmployee);
    },
    createMembership: async (groupId, rankId, characterId, userId) => {
        await db.businessEmployee.create({ data: { businessId: groupId, businessRoleId: rankId, characterId, userId } });
    },
    moveMembership: async (id, rankId) => { await db.businessEmployee.update({ where: { id }, data: { businessRoleId: rankId } }); },
    deleteMemberships: async ids => { await db.businessEmployee.deleteMany({ where: { id: { in: ids } } }); },
};

