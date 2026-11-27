'use strict';

const { MessageFlags } = require('discord.js');
const { isAdmin } = require('../utils/permissions');
const autoEmoji = require('./autoEmoji');
const { joinChannel } = require('../voice');

async function handleSlash(interaction) {
  if (!interaction.isChatInputCommand()) return false;

  const allowed = ['add', 'remove', 'reset', 'listemo', 'say', 'vc'].includes(interaction.commandName);
  if (!allowed) return false;

  if (!isAdmin(interaction.member)) {
    await interaction.reply({ content: "You don't have permission!", flags: MessageFlags.Ephemeral });
    return true;
  }

  try {
    if (interaction.commandName === 'add' && interaction.options.getSubcommand() === 'emo') {
      const word = interaction.options.getString('word');
      const emoji = interaction.options.getString('emoji');
      if (!autoEmoji.isValidEmoji(interaction.client, emoji)) {
        await interaction.reply({ content: 'Invalid emoji! Use a server emoji or a unicode emoji.', flags: MessageFlags.Ephemeral });
        return true;
      }
      autoEmoji.add(word, emoji);
      await interaction.reply({ content: 'Done!', flags: MessageFlags.Ephemeral });
      return true;
    }

    if (interaction.commandName === 'remove' && interaction.options.getSubcommand() === 'emo') {
      const word = interaction.options.getString('word');
      const emoji = interaction.options.getString('emoji');
      const removed = autoEmoji.remove(word, emoji);
      await interaction.reply({ content: removed ? 'Done!' : 'Invalid command usage!', flags: MessageFlags.Ephemeral });
      return true;
    }

    if (interaction.commandName === 'reset' && interaction.options.getSubcommand() === 'emo') {
      autoEmoji.reset();
      await interaction.reply({ content: 'Done!', flags: MessageFlags.Ephemeral });
      return true;
    }

    if (interaction.commandName === 'listemo') {
      await interaction.reply({ content: autoEmoji.list().slice(0, 1900), flags: MessageFlags.Ephemeral });
      return true;
    }

    if (interaction.commandName === 'say') {
      const content = interaction.options.getString('message');
      if (!content) {
        await interaction.reply({ content: 'Invalid command usage!', flags: MessageFlags.Ephemeral });
        return true;
      }
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        await interaction.channel.send({ content, allowedMentions: { parse: ['users', 'roles'] } });
      } catch (err) {
        await interaction.editReply({ content: `Command failed: ${err.message}` });
        return true;
      }
      await interaction.deleteReply().catch(() => {});
      return true;
    }

    if (interaction.commandName === 'vc') {
      const channel = interaction.options.getChannel('channel');
      if (!channel || !channel.isVoiceBased()) {
        await interaction.reply({ content: 'Invalid command usage!', flags: MessageFlags.Ephemeral });
        return true;
      }
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const conn = await joinChannel(interaction.client, channel.id);
      if (!conn) {
        await interaction.editReply({ content: 'Command failed: could not join voice channel.' });
        return true;
      }
      await interaction.editReply({ content: `Joined ${channel} (self-muted & self-deafened). Will leave automatically after 24 hours.` });
      return true;
    }
  } catch (err) {
    const message = `Command failed: ${err.message}`;
    if (interaction.deferred || interaction.replied) await interaction.editReply({ content: message });
    else await interaction.reply({ content: message, flags: MessageFlags.Ephemeral });
  }
  return true;
}

module.exports = { handleSlash };
