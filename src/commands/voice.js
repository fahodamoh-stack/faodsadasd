'use strict';

const { PermissionFlagsBits } = require('discord.js');
const { joinChannel, leaveChannel } = require('../voice');

module.exports = [
  {
    name: 'joinvc',
    description: 'Join your current voice channel and stay there',
    usage: 'joinvc',
    admin: true,
    run: async (ctx) => {
      const member = ctx.member;
      const voiceChannel = member && member.voice && member.voice.channel;
      if (!voiceChannel) return ctx.reply('Invalid command usage!');
      const conn = await joinChannel(ctx.client, voiceChannel.id);
      if (!conn) return ctx.reply('Command failed: could not join voice channel.');
      return null;
    },
  },
  {
    name: 'leavevc',
    description: 'Leave the voice channel',
    usage: 'leavevc',
    admin: true,
    run: async (ctx) => {
      await leaveChannel(ctx.client, ctx.guild.id);
      return null;
    },
  },
];
