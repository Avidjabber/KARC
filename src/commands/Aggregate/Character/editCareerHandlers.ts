import { ButtonInteraction, MessageFlags } from 'discord.js';
import { buildPickList } from '../../../core/pagination.js';
import { db } from '../../../db/index.js';
import { loadAuthorizedSession, renderPanel } from './editShared.js';

// Same layout and component budget as the residence list — see editResidenceHandlers.ts.
const PAGE_SIZE = 10;

function buildCareerListComponents(
    sessionId:       string,
    careers:         Array<{ id: string; value: string }>,
    currentCareerId: string | null,
    page:            number,
): unknown[] {
    return [
        ...buildPickList({
            header:   '## Choose a Career',
            items:    careers.map(c => {
                const isCurrent = c.id === currentCareerId;
                return {
                    text:     isCurrent ? `**${c.value}** — *current*` : c.value,
                    customId: `character_editpanel_career_select:${sessionId}:${c.id}`,
                    label:    isCurrent ? 'Current' : 'Select',
                    style:    isCurrent ? 2 : 1,
                    disabled: isCurrent,
                };
            }),
            page,
            pageId:   p => `character_editpanel_career_page:${sessionId}:${p}`,
            pageSize: PAGE_SIZE,
        }),
        { type: 1, components: [
            { type: 2, style: 4, label: 'Clear Career', custom_id: `character_editpanel_career_clear:${sessionId}`, disabled: currentCareerId === null },
            { type: 2, style: 2, label: 'Cancel', custom_id: `character_editpanel_back:${sessionId}` },
        ] },
    ];
}

/** Shows a page of careers; with no page given, opens on the page holding the current career. */
async function showCareerPage(interaction: ButtonInteraction, sessionId: string, page: number | null): Promise<void> {
    const session = await loadAuthorizedSession(interaction, sessionId);
    if (!session) return;

    const careers   = await db.career.findMany({ orderBy: { value: 'asc' } });
    const currentId = session.draft.career?.id ?? null;

    if (page === null) {
        const currentIndex = currentId ? careers.findIndex(c => c.id === currentId) : -1;
        page = currentIndex >= 0 ? Math.floor(currentIndex / PAGE_SIZE) : 0;
    }

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: buildCareerListComponents(sessionId, careers, currentId, page),
    } as never);
}

// customId: character_editpanel_career:<sessionId>
export async function handleEditPanelCareerButton(interaction: ButtonInteraction): Promise<void> {
    const sessionId = interaction.customId.slice('character_editpanel_career:'.length);
    await showCareerPage(interaction, sessionId, null);
}

// customId: character_editpanel_career_page:<sessionId>:<page>
export async function handleEditPanelCareerPage(interaction: ButtonInteraction): Promise<void> {
    const [, sessionId, pageStr] = interaction.customId.split(':');
    await showCareerPage(interaction, sessionId, parseInt(pageStr, 10) || 0);
}

// customId: character_editpanel_career_select:<sessionId>:<careerId>
export async function handleEditPanelCareerSelect(interaction: ButtonInteraction): Promise<void> {
    const [, sessionId, careerId] = interaction.customId.split(':');

    const session = await loadAuthorizedSession(interaction, sessionId);
    if (!session) return;

    const career = await db.career.findUnique({ where: { id: careerId } });
    session.draft.career = career ? { id: career.id, value: career.value } : null;

    await renderPanel(interaction, sessionId);
}

// customId: character_editpanel_career_clear:<sessionId>
export async function handleEditPanelCareerClear(interaction: ButtonInteraction): Promise<void> {
    const sessionId = interaction.customId.slice('character_editpanel_career_clear:'.length);

    const session = await loadAuthorizedSession(interaction, sessionId);
    if (!session) return;

    session.draft.career = null;
    await renderPanel(interaction, sessionId);
}
