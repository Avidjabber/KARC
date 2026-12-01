import { ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js';
import { businessAdapter, factionAdapter } from '../../../core/groups/adapter.js';
import { executeExport } from '../../../core/groups/export.js';

export const data = new SlashCommandBuilder()
    .setName('data')
    .setDescription('Import and export KARC data')
    .addSubcommand(sub =>
        sub
            .setName('exportfaction')
            .setDescription('Export a faction (ranks, promotions, members) to an Excel file')
            .addStringOption(opt =>
                opt
                    .setName('code_name')
                    .setDescription('Code name of the faction to export')
                    .setRequired(true),
            ),
    )
    .addSubcommand(sub =>
        sub
            .setName('exportbusiness')
            .setDescription('Export a business (ranks, promotions, employees) to an Excel file')
            .addStringOption(opt =>
                opt
                    .setName('code_name')
                    .setDescription('Code name of the business to export')
                    .setRequired(true),
            ),
    );

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const sub = interaction.options.getSubcommand();
    if (sub === 'exportfaction')  return executeExport(factionAdapter, interaction);
    if (sub === 'exportbusiness') return executeExport(businessAdapter, interaction);
}
