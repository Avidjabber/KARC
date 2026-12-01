import { businessAdapter } from './businessAdapter.js';
import { factionAdapter } from './factionAdapter.js';

// Factions and businesses keep separate tables but have the same shape: a group, ranks inside it, rank
// progressions, and characters holding one rank per group. Each adapter maps its tables onto the shared
// types below so the shared tooling (ranks, assign/hire, promote/demote, remove, views, export, sync) is
// written once. Each type's mapping lives in its own file: factionAdapter.ts and businessAdapter.ts.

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
    setOwner(id: string, ownerId: string): Promise<void>;
    /** Deletes the group; its ranks, promotions, and memberships cascade. Discord roles are not touched. */
    deleteGroup(id: string): Promise<void>;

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

export { businessAdapter, factionAdapter };

export function adapterFor(kind: string): GroupAdapter {
    return kind === 'business' ? businessAdapter : factionAdapter;
}
