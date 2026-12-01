import { DEFAULT_GRAPH_THEME, GRAPH_THEME_OPTIONS, isGraphTheme } from '../../../core/roleGraph.js';
import { isServerAdmin } from '../../../core/permissions.js';
import { db } from '../../../db/index.js';

type EditableFaction = { id: string; name: string; codeName: string; backgroundTheme: string };

/** Server admins, the owner, and members holding a Can Manage Faction role may edit a faction's settings. */
export async function canEditFaction(
    faction:       { id: string; ownerId: string },
    interaction: Parameters<typeof isServerAdmin>[0] & { user: { id: string } },
): Promise<boolean> {
    if (isServerAdmin(interaction) || faction.ownerId === interaction.user.id) return true;
    const manager = await db.factionRoleMember.findFirst({
        where: { factionId: faction.id, userId: interaction.user.id, factionRole: { canManageFaction: true } },
    });
    return !!manager;
}

export function buildFactionEditModal(faction: EditableFaction): object {
    const current = isGraphTheme(faction.backgroundTheme) ? faction.backgroundTheme : DEFAULT_GRAPH_THEME;
    return {
        title:      'Edit Faction',
        custom_id:  `faction_edit_modal:${faction.id}`,
        components: [
            {
                type:      18,
                label:     'Display Name',
                component: { type: 4, custom_id: 'name', style: 1, max_length: 200, required: true, value: faction.name },
            },
            {
                type:        18,
                label:       'Code Name',
                description: 'Lowercase letters, numbers, and underscores only — must be unique in this server',
                component:   { type: 4, custom_id: 'code_name', style: 1, max_length: 200, required: true, value: faction.codeName },
            },
            {
                type:        18,
                label:       'Background Theme',
                description: 'Decor behind the role graph image',
                component:   {
                    type:      21,
                    custom_id: 'background_theme',
                    required:  true,
                    options:   GRAPH_THEME_OPTIONS.map(o => ({ ...o, default: o.value === current })),
                },
            },
        ],
    };
}
