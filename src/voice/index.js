'use strict';

const { joinVoiceChannel, getVoiceConnection, VoiceConnectionStatus, entersState } = require('@discordjs/voice');
const { db } = require('../database/store');
const logger = require('../utils/logger');

const timers = new Map();
const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;

function clearTimer(guildId) {
  const t = timers.get(guildId);
  if (t) { clearTimeout(t); timers.delete(guildId); }
}

async function joinChannel(client, channelId, autoDisconnectMs = TWENTY_FOUR_HOURS) {
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel || !channel.isVoiceBased()) {
    logger.warn(`Voice channel ${channelId} is not available.`);
    return null;
  }
  try {
    const connection = joinVoiceChannel({
      channelId: channel.id,
      guildId: channel.guild.id,
      adapterCreator: channel.guild.voiceAdapterCreator,
      selfDeaf: true,
      selfMute: true,
    });
    await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
    db.setPath('settings.voiceChannel', channel.id);
    logger.ok(`Joined voice channel ${channel.name} (${channel.id}); self-muted & self-deafened.`);

    clearTimer(channel.guild.id);
    if (autoDisconnectMs > 0) {
      const t = setTimeout(() => {
        logger.info('24h voice timer elapsed; leaving voice channel.');
        leaveChannel(channel.guild.id);
      }, autoDisconnectMs);
      t.unref();
      timers.set(channel.guild.id, t);
    }
    return connection;
  } catch (err) {
    logger.error(`Voice join failed: ${err.message}`);
    return null;
  }
}

function leaveChannel(guildId) {
  clearTimer(guildId);
  const connection = getVoiceConnection(guildId);
  if (connection) {
    connection.destroy();
    logger.info('Left voice channel.');
  }
  db.setPath('settings.voiceChannel', null);
}

async function autoJoin(client) {
  const id = db.getPath('settings.voiceChannel');
  if (!id) return;
  try {
    const channel = await client.channels.fetch(id);
    if (channel && channel.isVoiceBased()) await joinChannel(client, id);
  } catch {
    db.setPath('settings.voiceChannel', null);
  }
}

module.exports = { joinChannel, leaveChannel, autoJoin, getVoiceConnection, TWENTY_FOUR_HOURS };
