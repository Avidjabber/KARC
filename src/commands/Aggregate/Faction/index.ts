import { ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js';
import { execute as factionCreate } from './create.js';
import { execute as factionInfo } from './info.js';
import { execute as factionList } from './list.js';
import { factionAdapter } from '../../../core/groups/adapter.js';
import { executeAssign } from '../../../core/groups/assign.js';
import { executeDeleteGroup } from '../../../core/groups/deleteGroup.js';
import { executeProgression } from '../../../core/groups/progression.js';
import { executeRanks } from '../../../core/groups/ranksPanel.js';
import { executePublicView } from '../../../core/groups/publicViews.js';
import { executeBrowseRemove, executeRemove } from '../../../core/groups/remove.js';
import { executeTransfer } from '../../../core/groups/transfer.js';

export const data = new SlashCommandBuilder()
    .setName('faction')
    .setDescription('Manage factions')
    .addSubcommand(sub =>
        sub
            .setName('create')
            .setDescription('Create a new faction'),
    )
    .addSubcommand(sub =>
        sub
            .setName('transferownership')
            .setDescription('Transfer ownership of a faction to another server member')
            .addStringOption(opt =>
                opt
                    .setName('code_name')
                    .setDescription('Code name of the faction to transfer')
                    .setRequired(true),
            )
            .addUserOption(opt =>
                opt
                    .setName('user')
                    .setDescription('Server member to transfer ownership to')
                    .setRequired(true),
            ),
    )
    .addSubcommand(sub =>
        sub
            .setName('viewranks')
            .setDescription('Post a faction\'s rank chart in this channel'),
    )
    .addSubcommand(sub =>
        sub
            .setName('info')
            .setDescription('View the members and ranks of a faction')
            .addStringOption(opt =>
                opt
                    .setName('code_name')
                    .setDescription('Code name of the faction')
                    .setRequired(true),
            ),
    )
    .addSubcommand(sub =>
        sub
            .setName('viewmembers')
            .setDescription('Post a faction\'s member list in this channel'),
    )
    .addSubcommand(sub =>
        sub
            .setName('list')
            .setDescription('List all factions in this server'),
    )
    .addSubcommand(sub =>
        sub
            .setName('ranks')
            .setDescription('Create and edit a faction\'s ranks, permissions, and promotions'),
    )
    .addSubcommand(sub =>
        sub
            .setName('assign')
            .setDescription('Assign one of a member\'s characters to a rank in a faction')
            .addUserOption(opt =>
                opt
                    .setName('user')
                    .setDescription('Server member whose character to assign')
                    .setRequired(true),
            ),
    )
    .addSubcommand(sub =>
        sub
            .setName('promote')
            .setDescription('Promote one of a member\'s characters along its faction\'s promotions')
            .addUserOption(opt =>
                opt
                    .setName('user')
                    .setDescription('Server member to promote')
                    .setRequired(true),
            ),
    )
    .addSubcommand(sub =>
        sub
            .setName('demote')
            .setDescription('Demote one of a member\'s characters along its faction\'s promotions')
            .addUserOption(opt =>
                opt
                    .setName('user')
                    .setDescription('Server member to demote')
                    .setRequired(true),
            ),
    )
    .addSubcommand(sub =>
        sub
            .setName('remove')
            .setDescription('Remove a character belonging to a member from a faction')
            .addUserOption(opt =>
                opt
                    .setName('user')
                    .setDescription('Server member whose character to remove')
                    .setRequired(true),
            ),
    )
    .addSubcommand(sub =>
        sub
            .setName('removemembers')
            .setDescription('Browse a faction\'s members and remove characters from it'),
    )
    .addSubcommand(sub =>
        sub
            .setName('delete')
            .setDescription('Delete a faction you own (or any, as an Administrator) — keeps its Discord roles'),
    );

export const modalSubcommands = new Set(['create']);

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const sub = interaction.options.getSubcommand();
    if (sub === 'create')            return factionCreate(interaction);
    if (sub === 'transferownership') return executeTransfer(factionAdapter, interaction);
    if (sub === 'viewranks')         return executePublicView(factionAdapter, interaction, 'ranks');
    if (sub === 'info')              return factionInfo(interaction);
    if (sub === 'viewmembers')       return executePublicView(factionAdapter, interaction, 'members');
    if (sub === 'delete')            return executeDeleteGroup(factionAdapter, interaction);
    if (sub === 'list')              return factionList(interaction);
    if (sub === 'ranks')             return executeRanks(factionAdapter, interaction);
    if (sub === 'assign')            return executeAssign(factionAdapter, interaction);
    if (sub === 'promote')           return executeProgression(factionAdapter, interaction, 'up');
    if (sub === 'demote')            return executeProgression(factionAdapter, interaction, 'down');
    if (sub === 'remove')            return executeRemove(factionAdapter, interaction);
    if (sub === 'removemembers')     return executeBrowseRemove(factionAdapter, interaction);
}
