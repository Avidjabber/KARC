import { buildPickList } from '../../../core/pagination.js';

export type PickAction = 'viewroles' | 'viewmembers' | 'removemembers';

const PICK_TEXT: Record<PickAction, { header: string; label: string }> = {
    viewroles:     { header: '## Post a Role Chart\n-# Choose a faction to post in this channel. Posting a faction again replaces its previous chart here.',  label: 'Post' },
    viewmembers:   { header: '## Post a Member List\n-# Choose a faction to post in this channel. Posting a faction again replaces its previous list here.', label: 'Post' },
    removemembers: { header: '## Remove Members\n-# Choose a faction to remove members from.', label: 'Select' },
};

export type PickableFaction = { id: string; codeName: string; name: string };

export function buildFactionPickerComponents(factions: PickableFaction[], page: number, action: PickAction): unknown[] {
    return buildPickList({
        header: PICK_TEXT[action].header,
        items:  factions.map(f => ({ text: `**${f.name}**\n-# ${f.codeName}`, customId: `faction_pick_view:${action}:${f.id}`, label: PICK_TEXT[action].label })),
        page,
        pageId: p => `faction_pick_page:${action}:${p}`,
    });
}
