import { AttachmentBuilder, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import ExcelJS from 'exceljs';
import { colors } from '../../../core/colors.js';
import { replyError } from '../../../core/reply.js';
import { db } from '../../../db/index.js';

const FORMAT_VERSION = 1;

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const codeName = interaction.options.getString('code_name', true);
    const guildId  = interaction.guildId!;
    const userId   = interaction.user.id;

    const faction = await db.faction.findUnique({
        where:   { guildId_codeName: { guildId, codeName: codeName.trim().toLowerCase() } },
        include: {
            roles: {
                orderBy: { position: 'asc' },
                include: { progressionsTo: { include: { toRole: { select: { name: true } } } } },
            },
            members: {
                orderBy: [{ factionRole: { position: 'asc' } }, { character: { name: 'asc' } }],
                include: { factionRole: { select: { name: true } }, character: { select: { userId: true, name: true, bio: true } } },
            },
        },
    });

    if (!faction) {
        await replyError(interaction, `No faction with code name \`${codeName}\` exists in this server.`);
        return;
    }

    let permitted = faction.ownerId === userId;
    if (!permitted) {
        const manageFaction = await db.factionRoleMember.findFirst({
            where: { factionId: faction.id, userId, factionRole: { canManageFaction: true } },
        });
        if (manageFaction) permitted = true;
    }

    if (!permitted) {
        await replyError(interaction, 'Only the faction owner or a member who can manage the faction can export it.');
        return;
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'KARC';
    workbook.created = new Date();

    // ── Faction ────────────────────────────────────────────────────────────────
    const factionSheet = workbook.addWorksheet('Faction');
    factionSheet.columns = [
        { header: 'field', key: 'field', width: 16 },
        { header: 'value', key: 'value', width: 50 },
    ];
    factionSheet.addRows([
        { field: 'formatVersion', value: FORMAT_VERSION },
        { field: 'name',          value: faction.name },
        { field: 'codeName',      value: faction.codeName },
        { field: 'ownerId',       value: faction.ownerId },
        { field: 'guildId',       value: faction.guildId },
        { field: 'createdAt',     value: faction.createdAt.toISOString() },
        { field: 'exportedAt',    value: new Date().toISOString() },
    ]);

    // ── Roles ────────────────────────────────────────────────────────────────
    const rolesSheet = workbook.addWorksheet('Roles');
    rolesSheet.columns = [
        { header: 'name',                 key: 'name',                 width: 24 },
        { header: 'subName',              key: 'subName',              width: 24 },
        { header: 'position',             key: 'position',             width: 10 },
        { header: 'color',                key: 'color',                width: 10 },
        { header: 'discordRoleId',        key: 'discordRoleId',        width: 22 },
        { header: 'canManageFaction',       key: 'canManageFaction',       width: 16 },
        { header: 'canManageAssignments', key: 'canManageAssignments', width: 20 },
    ];
    for (const role of faction.roles) {
        rolesSheet.addRow({
            name:                 role.name,
            subName:              role.subName ?? '',
            position:             role.position,
            color:                role.color ?? '',
            discordRoleId:        role.discordRoleId ?? '',
            canManageFaction:       role.canManageFaction,
            canManageAssignments: role.canManageAssignments,
        });
    }

    // ── Progressions (which roles can promote into which) ───────────────────
    const progressionsSheet = workbook.addWorksheet('Progressions');
    progressionsSheet.columns = [
        { header: 'fromRole', key: 'fromRole', width: 24 },
        { header: 'toRole',   key: 'toRole',   width: 24 },
    ];
    for (const role of faction.roles) {
        for (const p of role.progressionsTo) {
            progressionsSheet.addRow({ fromRole: role.name, toRole: p.toRole.name });
        }
    }

    // ── Characters (the characters linked to this faction, with their bios) ───
    const charactersSheet = workbook.addWorksheet('Characters');
    charactersSheet.columns = [
        { header: 'userId', key: 'userId', width: 22 },
        { header: 'name',   key: 'name',   width: 28 },
        { header: 'bio',    key: 'bio',    width: 60 },
    ];
    for (const member of faction.members) {
        charactersSheet.addRow({
            userId: member.character.userId,
            name:   member.character.name,
            bio:    member.character.bio ?? '',
        });
    }

    // ── Members ──────────────────────────────────────────────────────────────
    const membersSheet = workbook.addWorksheet('Members');
    membersSheet.columns = [
        { header: 'userId',        key: 'userId',        width: 22 },
        { header: 'characterName', key: 'characterName', width: 28 },
        { header: 'role',          key: 'role',          width: 24 },
        { header: 'assignedAt',    key: 'assignedAt',    width: 24 },
    ];
    for (const member of faction.members) {
        membersSheet.addRow({
            userId:        member.userId,
            characterName: member.character.name,
            role:          member.factionRole.name,
            assignedAt:    member.assignedAt.toISOString(),
        });
    }

    for (const sheet of [factionSheet, rolesSheet, progressionsSheet, charactersSheet, membersSheet]) {
        sheet.getRow(1).font = { bold: true };
    }

    const buffer        = await workbook.xlsx.writeBuffer();
    const safeCodeName  = faction.codeName.replace(/[^a-z0-9_-]/gi, '_');
    const attachment    = new AttachmentBuilder(Buffer.from(buffer), { name: `${safeCodeName}.xlsx` });

    await interaction.editReply({
        flags:      MessageFlags.IsComponentsV2,
        files:      [attachment],
        components: [{
            type:         17,
            accent_color: colors.success,
            components:   [{
                type:    10,
                content: `Exported **${faction.name}** (\`${faction.codeName}\`) — ${faction.roles.length} role(s), ${faction.roles.reduce((n, r) => n + r.progressionsTo.length, 0)} progression(s), ${faction.members.length} member(s).`,
            }],
        }],
    } as never);
}
