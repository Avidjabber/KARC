import { ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js';
import { execute as dataExportFaction } from './exportFaction.js';

export const data = new SlashCommandBuilder()
    .setName('data')
    .setDescription('Import and export KARC data')
    .addSubcommand(sub =>
        sub
            .setName('exportfaction')
            .setDescription('Export a faction (roles, progressions, members) to an Excel file')
            .addStringOption(opt =>
                opt
                    .setName('code_name')
                    .setDescription('Code name of the faction to export')
                    .setRequired(true),
            ),
    );

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const sub = interaction.options.getSubcommand();
    if (sub === 'exportfaction') return dataExportFaction(interaction);
}
