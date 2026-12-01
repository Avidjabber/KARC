import { ButtonInteraction, MessageFlags } from 'discord.js';
import { buildPickList } from '../../../core/pagination.js';
import { db } from '../../../db/index.js';
import { loadAuthorizedSession, renderPanel } from './editShared.js';

// A full page is 40 components — exactly Discord's Components V2 cap: the standard pick list (container,
// header, divider, 10 rows × 3, page indicator = 34; ◀ ▶ row = 3) plus the Clear / Cancel row (3).
// Adding any other component to this screen means lowering the page size.
const PAGE_SIZE = 10;

function buildResidenceListComponents(
    sessionId:          string,
    residences:         Array<{ id: string; value: string }>,
    currentResidenceId: string | null,
    page:               number,
): unknown[] {
    return [
        ...buildPickList({
            header:   '## Choose a Residence',
            items:    residences.map(r => {
                const isCurrent = r.id === currentResidenceId;
                return {
                    text:     isCurrent ? `**${r.value}** — *current*` : r.value,
                    customId: `character_editpanel_residence_select:${sessionId}:${r.id}`,
                    label:    isCurrent ? 'Current' : 'Select',
                    style:    isCurrent ? 2 : 1,
                    disabled: isCurrent,
                };
            }),
            page,
            pageId:   p => `character_editpanel_residence_page:${sessionId}:${p}`,
            pageSize: PAGE_SIZE,
        }),
        { type: 1, components: [
            { type: 2, style: 4, label: 'Clear Residence', custom_id: `character_editpanel_residence_clear:${sessionId}`, disabled: currentResidenceId === null },
            { type: 2, style: 2, label: 'Cancel', custom_id: `character_editpanel_back:${sessionId}` },
        ] },
    ];
}

/** Shows a page of residences; with no page given, opens on the page holding the current residence. */
async function showResidencePage(interaction: ButtonInteraction, sessionId: string, page: number | null): Promise<void> {
    const session = await loadAuthorizedSession(interaction, sessionId);
    if (!session) return;

    const residences = await db.residence.findMany({ orderBy: { value: 'asc' } });
    const currentId  = session.draft.residence?.id ?? null;

    if (page === null) {
        const currentIndex = currentId ? residences.findIndex(r => r.id === currentId) : -1;
        page = currentIndex >= 0 ? Math.floor(currentIndex / PAGE_SIZE) : 0;
    }

    await interaction.update({
        flags:      MessageFlags.IsComponentsV2,
        components: buildResidenceListComponents(sessionId, residences, currentId, page),
    } as never);
}

// customId: character_editpanel_residence:<sessionId>
export async function handleEditPanelResidenceButton(interaction: ButtonInteraction): Promise<void> {
    const sessionId = interaction.customId.slice('character_editpanel_residence:'.length);
    await showResidencePage(interaction, sessionId, null);
}

// customId: character_editpanel_residence_page:<sessionId>:<page>
export async function handleEditPanelResidencePage(interaction: ButtonInteraction): Promise<void> {
    const [, sessionId, pageStr] = interaction.customId.split(':');
    await showResidencePage(interaction, sessionId, parseInt(pageStr, 10) || 0);
}

// customId: character_editpanel_residence_select:<sessionId>:<residenceId>
export async function handleEditPanelResidenceSelect(interaction: ButtonInteraction): Promise<void> {
    const [, sessionId, residenceId] = interaction.customId.split(':');

    const session = await loadAuthorizedSession(interaction, sessionId);
    if (!session) return;

    const residence = await db.residence.findUnique({ where: { id: residenceId } });
    session.draft.residence = residence ? { id: residence.id, value: residence.value } : null;

    await renderPanel(interaction, sessionId);
}

// customId: character_editpanel_residence_clear:<sessionId>
export async function handleEditPanelResidenceClear(interaction: ButtonInteraction): Promise<void> {
    const sessionId = interaction.customId.slice('character_editpanel_residence_clear:'.length);

    const session = await loadAuthorizedSession(interaction, sessionId);
    if (!session) return;

    session.draft.residence = null;
    await renderPanel(interaction, sessionId);
}
