import { AttachmentBuilder, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import ExcelJS from 'exceljs';
import { db } from '../../db/index.js';
import { colors } from '../colors.js';
import { replyError } from '../reply.js';
import { getGroupAccess } from './access.js';
import { GroupAdapter } from './adapter.js';

// /data exportfaction and /data exportbusiness — a group's ranks, promotions, and members as an Excel file.
// Needs full access (Administrator, owner, or a Can Manage Faction / Business rank).
//
// Format 2: the group sheet is named after its kind ("Faction" / "Business"), "Roles" became "Ranks", the
// permission columns are canManageGroup / canManageMembers, and "Progressions" became "Promotions" (format 1
// wrote the same rank in both of its columns).
const FORMAT_VERSION = 2;

export async function executeExport(adapter: GroupAdapter, interaction: ChatInputCommandInteraction): Promise<void> {
    const codeName = interaction.options.getString('code_name', true);

    const group = await adapter.findGroupByCode(interaction.guildId!, codeName);
    if (!group) {
        await replyError(interaction, `No ${adapter.noun} with code name \`${codeName}\` exists in this server.`);
        return;
    }

    if (!(await getGroupAccess(adapter, group, interaction))?.full) {
        await replyError(interaction, `Only the ${adapter.noun} owner, an Administrator, or someone with ${adapter.manageLabel} can export it.`);
        return;
    }

    const ranks      = await adapter.listRanks(group.id);
    const members    = await adapter.listGroupMembers(group.id);
    const characters = await db.character.findMany({ where: { id: { in: members.map(m => m.characterId) } }, select: { id: true, userId: true, name: true, bio: true } });
    const rankNames  = new Map(ranks.map(r => [r.id, r.name]));

    const workbook   = new ExcelJS.Workbook();
    workbook.creator = 'KARC';
    workbook.created = new Date();

    // ── Group ──────────────────────────────────────────────────────────────────
    const groupSheet = workbook.addWorksheet(adapter.Noun);
    groupSheet.columns = [
        { header: 'field', key: 'field', width: 16 },
        { header: 'value', key: 'value', width: 50 },
    ];
    groupSheet.addRows([
        { field: 'formatVersion', value: FORMAT_VERSION },
        { field: 'kind',          value: adapter.kind },
        { field: 'name',          value: group.name },
        { field: 'codeName',      value: group.codeName },
        { field: 'ownerId',       value: group.ownerId },
        { field: 'guildId',       value: group.guildId },
        { field: 'createdAt',     value: group.createdAt.toISOString() },
        { field: 'exportedAt',    value: new Date().toISOString() },
    ]);

    // ── Ranks ──────────────────────────────────────────────────────────────────
    const ranksSheet = workbook.addWorksheet('Ranks');
    ranksSheet.columns = [
        { header: 'name',             key: 'name',             width: 24 },
        { header: 'subName',          key: 'subName',          width: 24 },
        { header: 'position',         key: 'position',         width: 10 },
        { header: 'color',            key: 'color',            width: 10 },
        { header: 'discordRoleId',    key: 'discordRoleId',    width: 22 },
        { header: 'canManageGroup',   key: 'canManageGroup',   width: 16 },
        { header: 'canManageMembers', key: 'canManageMembers', width: 18 },
    ];
    for (const r of [...ranks].sort((a, b) => a.position - b.position)) {
        ranksSheet.addRow({
            name: r.name, subName: r.subName ?? '', position: r.position, color: r.color ?? '', discordRoleId: r.discordRoleId ?? '',
            canManageGroup: r.canManageGroup, canManageMembers: r.canManageMembers,
        });
    }

    // ── Promotions (which ranks promote into which) ────────────────────────────
    const promotionsSheet = workbook.addWorksheet('Promotions');
    promotionsSheet.columns = [
        { header: 'fromRank', key: 'fromRank', width: 24 },
        { header: 'toRank',   key: 'toRank',   width: 24 },
    ];
    let promotionCount = 0;
    for (const r of ranks) {
        for (const toId of r.leadsTo) {
            promotionsSheet.addRow({ fromRank: r.name, toRank: rankNames.get(toId) });
            promotionCount++;
        }
    }

    // ── Characters (the characters in this group, with their bios) ─────────────
    const charactersSheet = workbook.addWorksheet('Characters');
    charactersSheet.columns = [
        { header: 'userId', key: 'userId', width: 22 },
        { header: 'name',   key: 'name',   width: 28 },
        { header: 'bio',    key: 'bio',    width: 60 },
    ];
    for (const c of [...characters].sort((a, b) => a.name.localeCompare(b.name))) {
        charactersSheet.addRow({ userId: c.userId, name: c.name, bio: c.bio ?? '' });
    }

    // ── Members ────────────────────────────────────────────────────────────────
    const membersSheet = workbook.addWorksheet('Members');
    membersSheet.columns = [
        { header: 'userId',        key: 'userId',        width: 22 },
        { header: 'characterName', key: 'characterName', width: 28 },
        { header: 'rank',          key: 'rank',          width: 24 },
        { header: 'assignedAt',    key: 'assignedAt',    width: 24 },
    ];
    for (const m of members) {
        membersSheet.addRow({ userId: m.userId, characterName: m.characterName, rank: m.rank.name, assignedAt: m.assignedAt.toISOString() });
    }

    for (const sheet of [groupSheet, ranksSheet, promotionsSheet, charactersSheet, membersSheet]) {
        sheet.getRow(1).font = { bold: true };
    }

    const buffer     = await workbook.xlsx.writeBuffer();
    const attachment = new AttachmentBuilder(Buffer.from(buffer), { name: `${group.codeName.replace(/[^a-z0-9_-]/gi, '_')}.xlsx` });

    await interaction.editReply({
        flags:      MessageFlags.IsComponentsV2,
        files:      [attachment],
        components: [{
            type:         17,
            accent_color: colors.success,
            components:   [{ type: 10, content: `Exported **${group.name}** (\`${group.codeName}\`) — ${ranks.length} rank(s), ${promotionCount} promotion(s), ${members.length} ${adapter.memberNoun}(s).` }],
        }],
    } as never);
}
