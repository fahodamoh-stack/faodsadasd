'use strict';

const { ActivityType } = require('discord.js');
const { config, isIdSet } = require('../utils/config');
const { ensureTicketPanel } = require('../tickets/panel');
const { ensureRolePanel } = require('../reactionRoles/roles');
const { registerSlashCommands } = require('../slash/register');
const { loadApplicationEmojis } = require('../utils/emojis');
const logger = require('../utils/logger');

module.exports = {
  name: 'clientReady',
  once: true,
  execute: async (client) => {
    logger.ok(`Logged in as ${client.user.tag}`);
    const detectedGuild = client.guilds.cache.first()?.id;
    client.guildId = isIdSet(config.guildId) ? config.guildId : (detectedGuild || null);

    try {
      client.user.setActivity('MILAN | .help', { type: ActivityType.Watching });
    } catch (err) {
      logger.debug(`Activity update failed: ${err.message}`);
    }

    try {
      const count = await loadApplicationEmojis(client);
      if (count) logger.ok(`Loaded ${count} application emoji(s).`);
    } catch (err) {
      logger.error(`Application emoji setup failed: ${err.message}`);
    }

    try {
      await ensureTicketPanel(client);
    } catch (err) {
      logger.error(`Ticket panel setup failed: ${err.message}`);
    }

    try {
      await ensureRolePanel(client);
    } catch (err) {
      logger.error(`Reaction role panel setup failed: ${err.message}`);
    }

    await registerSlashCommands(client, client.guildId);
  },
};
