'use strict';

const { PermissionFlagsBits } = require('discord.js');
const music = require('../music');
const logger = require('../utils/logger');

module.exports = [
  {
    name: 'play',
    description: 'Play a song from YouTube (link or search)',
    usage: 'play [url or search]',
    admin: true,
    run: async (ctx) => {
      const vc = ctx.member && ctx.member.voice && ctx.member.voice.channel;
      if (!vc) return ctx.reply('Invalid command usage!');
      const query = ctx.args.join(' ').trim();
      if (!query) return ctx.reply('Invalid command usage!');
      try {
        await music.play(ctx.guild, vc, query, ctx.channel);
      } catch (err) {
        logger.error(`Play failed: ${err.stack || err.message}`);
        return ctx.reply(`Command failed: ${err.message}`);
      }
      return null;
    },
  },
  {
    name: 'skip',
    description: 'Skip the current song',
    usage: 'skip',
    admin: true,
    run: async (ctx) => {
      const ok = music.skip(ctx.guild.id);
      if (!ok) return ctx.reply('Invalid command usage!');
      return null;
    },
  },
  {
    name: 'stop',
    description: 'Stop music and leave',
    usage: 'stop',
    admin: true,
    run: async (ctx) => {
      const ok = music.stop(ctx.guild.id);
      if (!ok) return ctx.reply('Invalid command usage!');
      return null;
    },
  },
  {
    name: 'queue',
    description: 'Show the music queue',
    usage: 'queue',
    admin: true,
    run: async (ctx) => {
      await ctx.reply(music.queueList(ctx.guild.id));
      return null;
    },
  },
];
