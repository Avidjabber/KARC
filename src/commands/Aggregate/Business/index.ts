import { ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js';
import { execute as businessCreate } from './create.js';
import { execute as businessInfo } from './info.js';
import { execute as businessList } from './list.js';
import { execute as businessStatus } from './status.js';
import { execute as businessDirectory } from './directory.js';
import { businessAdapter } from '../../../core/groups/adapter.js';
import { executeAssign } from '../../../core/groups/assign.js';
import { executeDeleteGroup } from '../../../core/groups/deleteGroup.js';
import { executeProgression } from '../../../core/groups/progression.js';
import { executeRanks } from '../../../core/groups/ranksPanel.js';
import { executePublicView } from '../../../core/groups/publicViews.js';
import { executeBrowseRemove, executeRemove } from '../../../core/groups/remove.js';
import { executeTransfer } from '../../../core/groups/transfer.js';

export const data = new SlashCommandBuilder()
    .setName('business')
    .setDescription('Manage businesses')
    .addSubcommand(sub =>
        sub
            .setName('create')
            .setDescription('Create a new business'),
    )
    .addSubcommand(sub =>
        sub
            .setName('info')
            .setDescription('View a business\'s status and employees')
            .addStringOption(opt =>
                opt
                    .setName('code_name')
                    .setDescription('Code name of the business')
                    .setRequired(true),
            ),
    )
    .addSubcommand(sub =>
        sub
            .setName('list')
            .setDescription('List all businesses in this server and whether they are open'),
    )
    .addSubcommand(sub =>
        sub
            .setName('directory')
            .setDescription('Post a live directory of every business, whether it is open, and its services'),
    )
    .addSubcommand(sub =>
        sub
            .setName('open')
            .setDescription('Mark a business as open')
            .addStringOption(opt =>
                opt
                    .setName('code_name')
                    .setDescription('Code name of the business')
                    .setRequired(true),
            ),
    )
    .addSubcommand(sub =>
        sub
            .setName('close')
            .setDescription('Mark a business as closed')
            .addStringOption(opt =>
                opt
                    .setName('code_name')
                    .setDescription('Code name of the business')
                    .setRequired(true),
            ),
    )
    .addSubcommand(sub =>
        sub
            .setName('hire')
            .setDescription('Hire one of a member\'s characters into a business')
            .addUserOption(opt =>
                opt
                    .setName('user')
                    .setDescription('Server member whose character to hire')
                    .setRequired(true),
            ),
    )
    .addSubcommand(sub =>
        sub
            .setName('viewranks')
            .setDescription('Post the rank chart of a business in this channel'),
    )
    .addSubcommand(sub =>
        sub
            .setName('viewmembers')
            .setDescription('Post the staff list of a business in this channel'),
    )
    .addSubcommand(sub =>
        sub
            .setName('ranks')
            .setDescription('Create and edit a business\'s ranks, permissions, and promotions'),
    )
    .addSubcommand(sub =>
        sub
            .setName('promote')
            .setDescription('Promote one of a member\'s employees along its business\'s promotions')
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
            .setDescription('Demote one of a member\'s employees along its business\'s promotions')
            .addUserOption(opt =>
                opt
                    .setName('user')
                    .setDescription('Server member to demote')
                    .setRequired(true),
            ),
    )
    .addSubcommand(sub =>
        sub
            .setName('fire')
            .setDescription('Remove one of a member\'s characters from a business')
            .addUserOption(opt =>
                opt
                    .setName('user')
                    .setDescription('Server member whose character to fire')
                    .setRequired(true),
            ),
    )
    .addSubcommand(sub =>
        sub
            .setName('removeemployees')
            .setDescription('Browse the employees of a business and remove characters from it'),
    )
    .addSubcommand(sub =>
        sub
            .setName('transferownership')
            .setDescription('Transfer ownership of a business to another server member')
            .addStringOption(opt =>
                opt
                    .setName('code_name')
                    .setDescription('Code name of the business to transfer')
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
            .setName('delete')
            .setDescription('Delete a business you own (or any, as an Administrator) — keeps its Discord roles'),
    );

export const modalSubcommands = new Set(['create']);

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const sub = interaction.options.getSubcommand();
    if (sub === 'create')            return businessCreate(interaction);
    if (sub === 'info')              return businessInfo(interaction);
    if (sub === 'list')              return businessList(interaction);
    if (sub === 'directory')         return businessDirectory(interaction);
    if (sub === 'open')              return businessStatus(interaction, true);
    if (sub === 'close')             return businessStatus(interaction, false);
    if (sub === 'viewranks')         return executePublicView(businessAdapter, interaction, 'ranks');
    if (sub === 'viewmembers')       return executePublicView(businessAdapter, interaction, 'members');
    if (sub === 'ranks')             return executeRanks(businessAdapter, interaction);
    if (sub === 'hire')              return executeAssign(businessAdapter, interaction);
    if (sub === 'promote')           return executeProgression(businessAdapter, interaction, 'up');
    if (sub === 'demote')            return executeProgression(businessAdapter, interaction, 'down');
    if (sub === 'fire')              return executeRemove(businessAdapter, interaction);
    if (sub === 'removeemployees')   return executeBrowseRemove(businessAdapter, interaction);
    if (sub === 'transferownership') return executeTransfer(businessAdapter, interaction);
    if (sub === 'delete')            return executeDeleteGroup(businessAdapter, interaction);
}
