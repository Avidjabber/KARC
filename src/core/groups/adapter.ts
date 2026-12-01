import { db } from '../../db/index.js';

// Factions and businesses keep separate tables but have the same shape: a group, ranks inside it, rank
// progressions, and characters holding one rank per group. Each adapter maps its tables onto the shared
// types below so the rank tooling (ranks panel, assign/hire, promote/demote, fire, sync) is written once.

export type GroupKind = 'faction' | 'business';

export type Group = {
    id:            string;
    guildId:       string;
    name:          string;
    codeName:      string;
    ownerId:         string;
    discordRoleId:   string | null;
    backgroundTheme: string;  // decor behind the rank chart
    createdAt:       Date;
};

export type Rank = {
    id:               string;
    groupId:          string;
    name:             string;
    subName:          string | null;
    position:         number;
    color:            string | null;
    discordRoleId:    string | null;
    /** Can Manage Faction / Can Manage Business — full control: ranks, progressions, any assignment. */
    canManageGroup:   boolean;
    /** Can Manage Assignments / Can Manage Employees — may assign/promote/demote/remove below their own rank. */
    canManageMembers: boolean;
};

export type RankWithLinks = Rank & {
    leadsTo:     string[];  // rank ids this rank promotes into
    reachedFrom: string[];  // rank ids that promote into this rank
    memberIds:   string[];  // Discord user ids of every character holding this rank
};

export type Membership = {
    id:          string;
    groupId:     string;
    rankId:      string;
    characterId: string;
    userId:      string;
    assignedAt:  Date;
};

export type MembershipDetail = Membership & {
    characterName: string;
    groupName:     string;
    rank:          Rank;
};

export type RankInput = Omit<Rank, 'id'>;

export interface GroupAdapter {
    kind:         GroupKind;
    noun:         string;   // 'faction' / 'business'
    Noun:         string;   // 'Faction' / 'Business'
    memberNoun:   string;   // 'member' / 'employee'
    manageLabel:  string;   // label of canManageGroup
    membersLabel: string;   // label of canManageMembers

    getGroup(id: string): Promise<Group | null>;
    /** Looks up a group by code name — code names are unique per server. */
    findGroupByCode(guildId: string, codeName: string): Promise<Group | null>;
    listGroups(guildId: string): Promise<Group[]>;
    setGroupDiscordRole(id: string, discordRoleId: string): Promise<void>;

    getRank(id: string): Promise<Rank | null>;
    /** Every rank in the group, highest position first, with its progression links and holders. */
    listRanks(groupId: string): Promise<RankWithLinks[]>;
    createRank(data: RankInput): Promise<Rank>;
    updateRank(id: string, data: Partial<RankInput>): Promise<void>;
    deleteRank(id: string): Promise<void>;
    setProgression(fromRankId: string, toRankId: string, linked: boolean): Promise<void>;

    getMembership(id: string): Promise<MembershipDetail | null>;
    findMembership(groupId: string, characterId: string): Promise<MembershipDetail | null>;
    /** A user's memberships in every group of this kind in the server. */
    listUserMemberships(guildId: string, userId: string): Promise<MembershipDetail[]>;
    /** Every rank the user's characters hold in the group. */
    listUserRanks(groupId: string, userId: string): Promise<Rank[]>;
    /** Every membership in the group. */
    listGroupMemberships(groupId: string): Promise<Membership[]>;
    /** Every membership in the group with its character and rank, highest rank first, then by character name. */
    listGroupMembers(groupId: string): Promise<MembershipDetail[]>;
    createMembership(groupId: string, rankId: string, characterId: string, userId: string): Promise<void>;
    moveMembership(id: string, rankId: string): Promise<void>;
    deleteMemberships(ids: string[]): Promise<void>;
}

// ── Faction ────────────────────────────────────────────────────────────────────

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

// ── Business ───────────────────────────────────────────────────────────────────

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

export function adapterFor(kind: string): GroupAdapter {
    return kind === 'business' ? businessAdapter : factionAdapter;
}
