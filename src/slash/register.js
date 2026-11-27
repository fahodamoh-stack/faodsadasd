'use strict';

const { SlashCommandBuilder } = require('discord.js');
const { config, isIdSet } = require('../utils/config');
const logger = require('../utils/logger');

function buildCommands() {
  return [
    new SlashCommandBuilder()
      .setName('say')
      .setDescription('Send a message as the bot')
      .addStringOption((o) => o.setName('message').setDescription('The message to send').setRequired(true))
      .toJSON(),
    new SlashCommandBuilder()
      .setName('vc')
      .setDescription('Join a voice channel and stay there (self-muted & self-deafened)')
      .addChannelOption((o) => o
        .setName('channel')
        .setDescription('Voice channel to join')
        .addChannelTypes(2)
        .setRequired(true))
      .toJSON(),
    new SlashCommandBuilder()
      .setName('add')
      .setDescription('Add a word that triggers an automatic reaction')
      .addSubcommand((sub) => sub
        .setName('emo')
        .setDescription('Add word and emoji')
        .addStringOption((o) => o.setName('word').setDescription('The word to watch for').setRequired(true))
        .addStringOption((o) => o.setName('emoji').setDescription('Unicode or custom server emoji').setRequired(true)))
      .toJSON(),
    new SlashCommandBuilder()
      .setName('remove')
      .setDescription('Remove an auto emoji word')
      .addSubcommand((sub) => sub
        .setName('emo')
        .setDescription('Remove a word or one of its emojis')
        .addStringOption((o) => o.setName('word').setDescription('The word').setRequired(true))
        .addStringOption((o) => o.setName('emoji').setDescription('Optional specific emoji').setRequired(false)))
      .toJSON(),
    new SlashCommandBuilder()
      .setName('reset')
      .setDescription('Delete all auto emoji settings')
      .addSubcommand((sub) => sub.setName('emo').setDescription('Clear every word'))
      .toJSON(),
    new SlashCommandBuilder()
      .setName('listemo')
      .setDescription('List auto emoji settings')
      .toJSON(),
  ];
}

async function registerSlashCommands(client, guildId = config.guildId) {
  if (!client.application) return;
  const target = isIdSet(guildId) ? guildId : undefined;
  try {
    await client.application.commands.set(buildCommands(), target);
    logger.ok(`Slash commands registered ${target ? `in guild ${target}` : 'globally'}.`);
  } catch (err) {
    logger.error(`Slash command registration failed: ${err.message}`);
  }
}

module.exports = { buildCommands, registerSlashCommands };
