'use strict';

const { config } = require('../utils/config');
const { welcomeChannel } = require('../utils/settings');
const logger = require('../utils/logger');

async function sendFirstWelcome(member) {
  const channel = welcomeChannel(member.client || member.guild.client, 'first');
  if (!channel || !channel.isTextBased()) {
    logger.warn('First welcome channel is not available.');
    return;
  }

  // 1) Mention the member + 2) send the sticker.
  try {
    await channel.send({
      content: `<@${member.id}>`,
      stickers: [config.stickers.welcome],
      allowedMentions: { parse: ['users'] },
    });
  } catch (err) {
    logger.warn(`Welcome sticker failed: ${err.message}`);
  }

  // 3) Send the welcome text as its own message (independent of the GIF welcome).
  try {
    await channel.send({
      content: 'ᴡᴇʟᴄᴏᴍᴇ ᴛᴏ ᴍɪʟᴀɴ',
      allowedMentions: { parse: [] },
    });
  } catch (err) {
    logger.error(`First welcome text failed: ${err.message}`);
  }
}

module.exports = { sendFirstWelcome };
