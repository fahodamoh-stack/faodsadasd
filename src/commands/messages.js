'use strict';

const { EmbedBuilder } = require('discord.js');
const { COLORS } = require('../utils/embeds');

module.exports = [
  {
    name: 'say',
    description: 'Send a message as the bot',
    usage: 'say [message]',
    admin: true,
    deleteImmediately: true,
    noSuccessReaction: true,
    run: async (ctx) => {
      const content = ctx.args.join(' ').trim();
      if (!content) return ctx.reply('Invalid command usage!');
      await ctx.channel.send({ content, allowedMentions: { parse: ['users', 'roles'] } });
      await ctx.logAdmin('Say', { reason: content });
      return null;
    },
  },
  {
    name: 'embed',
    description: 'Send an embed (title | message)',
    usage: 'embed [title | message]',
    admin: true,
    run: async (ctx) => {
      const content = ctx.args.join(' ').trim();
      if (!content) return ctx.reply('Invalid command usage!');
      const parts = content.split('|');
      const embed = new EmbedBuilder().setColor(COLORS.info).setTimestamp();
      if (parts.length > 1) embed.setTitle(parts[0].trim()).setDescription(parts.slice(1).join('|').trim());
      else embed.setDescription(content);
      await ctx.channel.send({ embeds: [embed], allowedMentions: { parse: [] } });
      await ctx.logAdmin('Embed', { reason: content });
      return ctx.reply('Done!');
    },
  },
];
