import { DEFAULT_GRAPH_THEME, GRAPH_THEME_OPTIONS, isGraphTheme } from '../../../core/roleGraph.js';
import { Caller, getGroupAccess } from '../../../core/groups/access.js';
import { factionAdapter, Group } from '../../../core/groups/adapter.js';

type EditableFaction = { id: string; name: string; codeName: string; backgroundTheme: string };

/** Full access to the faction (Administrator, owner, or a Can Manage Faction rank) is needed to edit its settings. */
export async function canEditFaction(faction: Group, caller: Caller): Promise<boolean> {
    return (await getGroupAccess(factionAdapter, faction, caller))?.full === true;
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
                description: 'Decor behind the rank chart',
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
