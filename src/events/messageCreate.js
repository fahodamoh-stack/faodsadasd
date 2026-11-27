'use strict';

const { handleMessage } = require('../commands');
const { checkAntiLink, checkAntiSpam } = require('../moderation/guards');
const { reactToMessage } = require('../slash/autoEmoji');

module.exports = {
  name: 'messageCreate',
  execute: async (client, message) => {
    if (!message.guild || message.author.bot) return;
    if (await checkAntiLink(message)) return;
    if (await checkAntiSpam(message)) return;
    if (await handleMessage(message, client)) return;
    await reactToMessage(message);
  },
};
