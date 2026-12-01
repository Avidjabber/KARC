import { AttachmentBuilder, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { colors } from '../../../core/colors.js';
import { buildRoleGraphBuffer, DEFAULT_GRAPH_THEME, isGraphTheme } from '../../../core/roleGraph.js';
import { buildFactionPickerComponents } from './factionPicker.js';
import { db } from '../../../db/index.js';

export type FactionWithRoles = {
    id:       string;
    codeName: string;
    name:     string;
    ownerId:  string;
    roles: Array<{
        id:          string;
        name:        string;
        position:    number;
        subName:     string | null;
        color:       string | null;
        progressionsFrom: Array<{ toRoleId: string }>;
        progressionsTo:   Array<{ fromRoleId: string }>;
        members:          Array<{ character: { name: string } }>;
    }>;
};

export function buildRolePanelComponents(faction: FactionWithRoles): unknown[] {
    return [
        {
            type: 17,
            components: [
                { type: 10, content: `## ${faction.name}` },
                { type: 10, content: `-# Owner: <@${faction.ownerId}>` },
                { type: 14, divider: true },
                { type: 12, items: [{ media: { url: 'attachment://roles.png' } }] },
                { type: 1, components: [
                    { type: 2, style: 1, label: 'Update', custom_id: `faction_viewroles_update:${faction.id}` },
                ]},
            ],
        },
    ];
}

export async function renderRoleView(factionId: string, guildId: string): Promise<{ files: AttachmentBuilder[]; components: unknown[] } | null> {
    const faction = await db.faction.findUnique({
        where:   { id: factionId },
        include: {
            roles: {
                include: {
                    progressionsFrom: { select: { toRoleId:   true } },
                    progressionsTo:   { select: { fromRoleId: true } },
                    members:          { select: { character: { select: { name: true } } } },
                },
                orderBy: { position: 'asc' },
            },
        },
    });

    if (!faction || faction.guildId !== guildId) return null;

    const theme       = isGraphTheme(faction.backgroundTheme) ? faction.backgroundTheme : DEFAULT_GRAPH_THEME;
    const graphBuffer = buildRoleGraphBuffer(faction.roles, faction.name, theme);
    const attachment  = new AttachmentBuilder(graphBuffer, { name: 'roles.png' });

    return { files: [attachment], components: buildRolePanelComponents(faction) };
}

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    // Always opens the (ephemeral) picker, even for a single faction — picking one posts its role chart
    // publicly; see handleFactionPickView.
    const factions = await db.faction.findMany({
        where:   { guildId: interaction.guildId! },
        select:  { id: true, codeName: true, name: true },
        orderBy: { name: 'asc' },
    });

    if (factions.length === 0) {
        await interaction.editReply({
            flags:      MessageFlags.IsComponentsV2,
            components: [{ type: 17, accent_color: colors.error, components: [{ type: 10, content: 'No factions exist in this server.' }] }],
        } as never);
        return;
    }

    await interaction.editReply({
        flags:      MessageFlags.IsComponentsV2,
        components: buildFactionPickerComponents(factions, 0, 'viewroles'),
    } as never);
}
