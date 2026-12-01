import { ButtonInteraction, MessageComponentInteraction, ModalSubmitInteraction, StringSelectMenuInteraction } from 'discord.js';
import { handleFactionCreateModal } from '../commands/Aggregate/Faction/createHandlers.js';
import { handleFactionTransferAccept, handleFactionTransferReject } from '../commands/Aggregate/Faction/transferOwnershipHandlers.js';
import { handleFactionInfoPage, handleFactionInfoStats, handleFactionInfoDone } from '../commands/Aggregate/Faction/infoHandlers.js';
import { handleFactionInfoEdit, handleFactionEditModal } from '../commands/Aggregate/Faction/editHandlers.js';
import { handleViewRolesUpdate } from '../commands/Aggregate/Faction/roleUpdateHandlers.js';
import { handleViewMembersUpdate, handleViewMembersPage } from '../commands/Aggregate/Faction/viewMembersUpdateHandlers.js';
import { handleFactionPickPage, handleFactionPickView } from '../commands/Aggregate/Faction/factionPickHandlers.js';
import { handleFactionListPage, handleFactionListInfo } from '../commands/Aggregate/Faction/listHandlers.js';
import { handleRemoveMembersPage, handleRemoveMembersRemove, handleRemoveMembersConfirm, handleRemoveMembersCancel } from '../commands/Aggregate/Faction/removeMembersHandlers.js';
import { handleHelpPage } from '../commands/TopLevel/Utility/help.js';
import { handleFactionDeletePage, handleFactionDeletePick, handleFactionDeleteConfirm, handleFactionDeleteCancel } from '../commands/Aggregate/Faction/deleteHandlers.js';
import {
    handleCharacterEditPage,
    handleCharacterEditPick,
    handleEditPanelNameButton,
    handleEditPanelBioButton,
    handleEditPanelBack,
    handleEditPanelDone,
    handleEditNameModal,
    handleEditBioModal,
} from '../commands/Aggregate/Character/editHandlers.js';
import { handleEditPanelCareerButton, handleEditPanelCareerPage, handleEditPanelCareerSelect, handleEditPanelCareerClear } from '../commands/Aggregate/Character/editCareerHandlers.js';
import {
    handleEditPanelResidenceButton,
    handleEditPanelResidencePage,
    handleEditPanelResidenceSelect,
    handleEditPanelResidenceClear,
} from '../commands/Aggregate/Character/editResidenceHandlers.js';
import { handleCharacterDeletePage, handleCharacterDeletePick, handleCharacterDeleteConfirm, handleCharacterDeleteCancel } from '../commands/Aggregate/Character/deleteHandlers.js';
import { handleCharacterInfoPage, handleCharacterInfoPick } from '../commands/Aggregate/Character/infoHandlers.js';
import { handlePurgePage, handlePurgeDelete, handlePurgeConfirm, handlePurgeCancel } from '../commands/Aggregate/Character/purgeHandlers.js';

import { handleBusinessCreateModal } from '../commands/Aggregate/Business/createHandlers.js';
import { handleBusinessInfoPage, handleBusinessInfoStatus, handleBusinessInfoDone, handleBusinessInfoEdit, handleBusinessEditModal } from '../commands/Aggregate/Business/infoHandlers.js';
import { handleBusinessListPage, handleBusinessListInfo } from '../commands/Aggregate/Business/list.js';
import { handleBusinessTransferAccept, handleBusinessTransferReject } from '../commands/Aggregate/Business/transferOwnership.js';
import { handleBusinessDeletePage, handleBusinessDeletePick, handleBusinessDeleteConfirm, handleBusinessDeleteCancel } from '../commands/Aggregate/Business/delete.js';
import {
    handleRanksGroupPage, handleRanksPanel, handleRanksDone, handleRankOpen, handleRankToggle, handleRankPromotions,
    handleRankPromotionSet, handleRankAdd, handleRankAddModal, handleRankEdit, handleRankEditModal, handleRankDelete, handleRankDeleteConfirm,
} from '../core/groups/ranksPanel.js';
import {
    handleAssignGroupPage, handleAssignGroupPick, handleAssignCharacterPage, handleAssignCharacterPick, handleAssignRankPage, handleAssignRankPick,
} from '../core/groups/assign.js';
import { handleProgressionMemberPage, handleProgressionMemberPick, handleProgressionRankPage, handleProgressionRankPick } from '../core/groups/progression.js';
import { handleRemovePage, handleRemovePick, handleRemoveConfirm, handleRemoveCancel } from '../core/groups/remove.js';

type AnyComponentInteraction =
    | MessageComponentInteraction
    | StringSelectMenuInteraction
    | ModalSubmitInteraction;

export interface ComponentHandler {
    prefix: string;
    handler: (interaction: AnyComponentInteraction) => Promise<void> | void;
}

// ── Modal handlers ─────────────────────────────────────────────────────────────
export const modalHandlers: ComponentHandler[] = [
    { prefix: 'faction_create_modal', handler: i => handleFactionCreateModal(i as ModalSubmitInteraction) },
    { prefix: 'faction_edit_modal:',  handler: i => handleFactionEditModal(i as ModalSubmitInteraction) },
    { prefix: 'character_editpanel_name_modal:', handler: i => handleEditNameModal(i as ModalSubmitInteraction) },
    { prefix: 'character_editpanel_bio_modal:',  handler: i => handleEditBioModal(i as ModalSubmitInteraction) },
    { prefix: 'business_create_modal', handler: i => handleBusinessCreateModal(i as ModalSubmitInteraction) },
    { prefix: 'business_edit_modal:',  handler: i => handleBusinessEditModal(i as ModalSubmitInteraction) },
    // Shared rank tooling — ids carry the group kind (faction / business) as their first field
    { prefix: 'rk_addm:',  handler: i => handleRankAddModal(i as ModalSubmitInteraction) },
    { prefix: 'rk_editm:', handler: i => handleRankEditModal(i as ModalSubmitInteraction) },
];

// ── Select menu handlers ───────────────────────────────────────────────────────
export const selectMenuHandlers: ComponentHandler[] = [
];

// ── Button handlers ────────────────────────────────────────────────────────────
export const buttonHandlers: ComponentHandler[] = [
    { prefix: 'faction_transfer_accept:', handler: i => handleFactionTransferAccept(i as ButtonInteraction) },
    { prefix: 'faction_transfer_reject:', handler: i => handleFactionTransferReject(i as ButtonInteraction) },
    { prefix: 'faction_info_page:',       handler: i => handleFactionInfoPage(i as ButtonInteraction) },
    { prefix: 'faction_info_stats:',      handler: i => handleFactionInfoStats(i as ButtonInteraction) },
    { prefix: 'faction_info_done:',        handler: i => handleFactionInfoDone(i as ButtonInteraction) },
    { prefix: 'faction_info_edit:',        handler: i => handleFactionInfoEdit(i as ButtonInteraction) },
    { prefix: 'faction_viewroles_update:', handler: i => handleViewRolesUpdate(i as ButtonInteraction) },
    { prefix: 'faction_viewmembers_update:', handler: i => handleViewMembersUpdate(i as ButtonInteraction) },
    { prefix: 'faction_viewmembers_page:',   handler: i => handleViewMembersPage(i as ButtonInteraction) },
    { prefix: 'faction_removemembers_page:',    handler: i => handleRemoveMembersPage(i as ButtonInteraction) },
    { prefix: 'faction_removemembers_remove:',  handler: i => handleRemoveMembersRemove(i as ButtonInteraction) },
    { prefix: 'faction_removemembers_confirm:', handler: i => handleRemoveMembersConfirm(i as ButtonInteraction) },
    { prefix: 'faction_removemembers_cancel',   handler: i => handleRemoveMembersCancel(i as ButtonInteraction) },
    { prefix: 'faction_pick_page:', handler: i => handleFactionPickPage(i as ButtonInteraction) },
    { prefix: 'faction_pick_view:', handler: i => handleFactionPickView(i as ButtonInteraction) },
    { prefix: 'faction_list_page:', handler: i => handleFactionListPage(i as ButtonInteraction) },
    { prefix: 'faction_list_info:', handler: i => handleFactionListInfo(i as ButtonInteraction) },
    { prefix: 'help_page:',       handler: i => handleHelpPage(i as ButtonInteraction) },
    { prefix: 'faction_delete_page:',    handler: i => handleFactionDeletePage(i as ButtonInteraction) },
    { prefix: 'faction_delete_pick:',    handler: i => handleFactionDeletePick(i as ButtonInteraction) },
    { prefix: 'faction_delete_confirm:', handler: i => handleFactionDeleteConfirm(i as ButtonInteraction) },
    { prefix: 'faction_delete_cancel',   handler: i => handleFactionDeleteCancel(i as ButtonInteraction) },
    { prefix: 'character_edit_page:',     handler: i => handleCharacterEditPage(i as ButtonInteraction) },
    { prefix: 'character_edit_pick:',     handler: i => handleCharacterEditPick(i as ButtonInteraction) },
    { prefix: 'character_delete_page:',   handler: i => handleCharacterDeletePage(i as ButtonInteraction) },
    { prefix: 'character_delete_pick:',   handler: i => handleCharacterDeletePick(i as ButtonInteraction) },
    { prefix: 'character_info_page:',     handler: i => handleCharacterInfoPage(i as ButtonInteraction) },
    { prefix: 'character_info_pick:',     handler: i => handleCharacterInfoPick(i as ButtonInteraction) },
    { prefix: 'character_delete_confirm:', handler: i => handleCharacterDeleteConfirm(i as ButtonInteraction) },
    { prefix: 'character_delete_cancel',   handler: i => handleCharacterDeleteCancel(i as ButtonInteraction) },
    { prefix: 'character_purge_page:',    handler: i => handlePurgePage(i as ButtonInteraction) },
    { prefix: 'character_purge_delete:',  handler: i => handlePurgeDelete(i as ButtonInteraction) },
    { prefix: 'character_purge_confirm:', handler: i => handlePurgeConfirm(i as ButtonInteraction) },
    { prefix: 'character_purge_cancel',   handler: i => handlePurgeCancel(i as ButtonInteraction) },
    { prefix: 'character_editpanel_name:', handler: i => handleEditPanelNameButton(i as ButtonInteraction) },
    { prefix: 'character_editpanel_bio:', handler: i => handleEditPanelBioButton(i as ButtonInteraction) },
    { prefix: 'character_editpanel_career:', handler: i => handleEditPanelCareerButton(i as ButtonInteraction) },
    { prefix: 'character_editpanel_career_page:', handler: i => handleEditPanelCareerPage(i as ButtonInteraction) },
    { prefix: 'character_editpanel_career_select:', handler: i => handleEditPanelCareerSelect(i as ButtonInteraction) },
    { prefix: 'character_editpanel_career_clear:', handler: i => handleEditPanelCareerClear(i as ButtonInteraction) },
    { prefix: 'character_editpanel_residence:', handler: i => handleEditPanelResidenceButton(i as ButtonInteraction) },
    { prefix: 'character_editpanel_residence_page:', handler: i => handleEditPanelResidencePage(i as ButtonInteraction) },
    { prefix: 'character_editpanel_residence_select:', handler: i => handleEditPanelResidenceSelect(i as ButtonInteraction) },
    { prefix: 'character_editpanel_residence_clear:', handler: i => handleEditPanelResidenceClear(i as ButtonInteraction) },
    { prefix: 'character_editpanel_back:', handler: i => handleEditPanelBack(i as ButtonInteraction) },
    { prefix: 'character_editpanel_done:', handler: i => handleEditPanelDone(i as ButtonInteraction) },
    { prefix: 'business_info_page:',       handler: i => handleBusinessInfoPage(i as ButtonInteraction) },
    { prefix: 'business_info_status:',     handler: i => handleBusinessInfoStatus(i as ButtonInteraction) },
    { prefix: 'business_info_done:',       handler: i => handleBusinessInfoDone(i as ButtonInteraction) },
    { prefix: 'business_info_edit:',       handler: i => handleBusinessInfoEdit(i as ButtonInteraction) },
    { prefix: 'business_list_page:',       handler: i => handleBusinessListPage(i as ButtonInteraction) },
    { prefix: 'business_list_info:',       handler: i => handleBusinessListInfo(i as ButtonInteraction) },
    // Shared rank tooling — ids carry the group kind (faction / business) as their first field
    { prefix: 'rk_grppage:',  handler: i => handleRanksGroupPage(i as ButtonInteraction) },
    { prefix: 'rk_grp:',      handler: i => handleRanksPanel(i as ButtonInteraction) },
    { prefix: 'rk_page:',     handler: i => handleRanksPanel(i as ButtonInteraction) },
    { prefix: 'rk_done',      handler: i => handleRanksDone(i as ButtonInteraction) },
    { prefix: 'rk_open:',     handler: i => handleRankOpen(i as ButtonInteraction) },
    { prefix: 'rk_tog:',      handler: i => handleRankToggle(i as ButtonInteraction) },
    { prefix: 'rk_progset:',  handler: i => handleRankPromotionSet(i as ButtonInteraction) },
    { prefix: 'rk_prog:',     handler: i => handleRankPromotions(i as ButtonInteraction) },
    { prefix: 'rk_add:',      handler: i => handleRankAdd(i as ButtonInteraction) },
    { prefix: 'rk_edit:',     handler: i => handleRankEdit(i as ButtonInteraction) },
    { prefix: 'rk_delok:',    handler: i => handleRankDeleteConfirm(i as ButtonInteraction) },
    { prefix: 'rk_del:',      handler: i => handleRankDelete(i as ButtonInteraction) },
    { prefix: 'as_grppage:',  handler: i => handleAssignGroupPage(i as ButtonInteraction) },
    { prefix: 'as_grp:',      handler: i => handleAssignGroupPick(i as ButtonInteraction) },
    { prefix: 'as_charpage:', handler: i => handleAssignCharacterPage(i as ButtonInteraction) },
    { prefix: 'as_char:',     handler: i => handleAssignCharacterPick(i as ButtonInteraction) },
    { prefix: 'as_rankpage:', handler: i => handleAssignRankPage(i as ButtonInteraction) },
    { prefix: 'as_rank:',     handler: i => handleAssignRankPick(i as ButtonInteraction) },
    { prefix: 'pd_page:',     handler: i => handleProgressionMemberPage(i as ButtonInteraction) },
    { prefix: 'pd_mem:',      handler: i => handleProgressionMemberPick(i as ButtonInteraction) },
    { prefix: 'pd_topage:',   handler: i => handleProgressionRankPage(i as ButtonInteraction) },
    { prefix: 'pd_to:',       handler: i => handleProgressionRankPick(i as ButtonInteraction) },
    { prefix: 'rm_page:',     handler: i => handleRemovePage(i as ButtonInteraction) },
    { prefix: 'rm_mem:',      handler: i => handleRemovePick(i as ButtonInteraction) },
    { prefix: 'rm_ok:',       handler: i => handleRemoveConfirm(i as ButtonInteraction) },
    { prefix: 'rm_cancel',    handler: i => handleRemoveCancel(i as ButtonInteraction) },
    { prefix: 'business_transfer_accept:', handler: i => handleBusinessTransferAccept(i as ButtonInteraction) },
    { prefix: 'business_transfer_reject:', handler: i => handleBusinessTransferReject(i as ButtonInteraction) },
    { prefix: 'business_delete_page:',     handler: i => handleBusinessDeletePage(i as ButtonInteraction) },
    { prefix: 'business_delete_pick:',     handler: i => handleBusinessDeletePick(i as ButtonInteraction) },
    { prefix: 'business_delete_confirm:',  handler: i => handleBusinessDeleteConfirm(i as ButtonInteraction) },
    { prefix: 'business_delete_cancel',    handler: i => handleBusinessDeleteCancel(i as ButtonInteraction) },
];
