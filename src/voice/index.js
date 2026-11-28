'use strict';

// 24/7 voice presence for Glory. No music, no yt-dlp, no ffmpeg needed.
const {
  joinVoiceChannel,
  getVoiceConnection,
  VoiceConnectionStatus,
  entersState,
} = require('@discordjs/voice');
const { db } = require('../database/store');
const logger = require('../utils/logger');

const WATCHDOG_MS = 30_000;
const RECONNECT_DELAY_MS = 5_000;

let watchdog = null;
const reconnectTimers = new Map();

function clearReconnect(guildId) {
  const timer = reconnectTimers.get(guildId);
  if (timer) { clearTimeout(timer); reconnectTimers.delete(guildId); }
}

async function joinChannel(client, channelId) {
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel || !channel.isVoiceBased()) {
    logger.warn(`Voice channel ${channelId} is not available.`);
    return null;
  }
  try {
    const existing = getVoiceConnection(channel.guild.id);
    if (existing && existing.joinConfig.channelId === channel.id && existing.state.status !== VoiceConnectionStatus.Destroyed) {
      db.setPath('settings.voiceChannel', channel.id);
      return existing;
    }
    if (existing) { try { existing.destroy(); } catch {} }

    const connection = joinVoiceChannel({
      channelId: channel.id,
      guildId: channel.guild.id,
      adapterCreator: channel.guild.voiceAdapterCreator,
      selfDeaf: true,
      selfMute: true,
    });
    await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
    db.setPath('settings.voiceChannel', channel.id);

    // Lock the room: only the bot may connect.
    try {
      await channel.permissionOverwrites.edit(channel.guild.id, { Connect: false, ViewChannel: true });
      await channel.permissionOverwrites.edit(channel.guild.members.me.id, { Connect: true, ViewChannel: true, Speak: true });
      logger.ok(`Locked voice channel ${channel.name}.`);
    } catch (err) {
      logger.warn(`Could not lock voice channel: ${err.message}`);
    }
    logger.ok(`Joined voice channel ${channel.name} (${channel.id}); self-muted & self-deafened.`);

    clearReconnect(channel.guild.id);

    // 24/7: rejoin automatically if Discord drops the connection.
    connection.on('error', (err) => logger.error(`Voice connection error: ${err.message}`));
    connection.on(VoiceConnectionStatus.Destroyed, () => {
      if (db.getPath('settings.voiceChannel') !== channel.id) return;
      clearReconnect(channel.guild.id);
      reconnectTimers.set(channel.guild.id, setTimeout(async () => {
        reconnectTimers.delete(channel.guild.id);
        if (db.getPath('settings.voiceChannel') !== channel.id) return;
        logger.warn('Voice connection dropped. Reconnecting for 24/7 presence...');
        const result = await joinChannel(client, channel.id).catch((e) => {
          logger.error(`24/7 reconnect failed: ${e.message}`);
          return null;
        });
        // Give up if the channel is gone, so the watchdog does not loop.
        if (!result) db.setPath('settings.voiceChannel', null);
      }, RECONNECT_DELAY_MS));
    });
    return connection;
  } catch (err) {
    logger.error(`Voice join failed: ${err.message}`);
    return null;
  }
}

async function leaveChannel(client, guildId) {
  clearReconnect(guildId);
  const connection = getVoiceConnection(guildId);
  let channelId = null;
  if (connection) {
    channelId = connection.joinConfig.channelId;
    connection.destroy();
    logger.info('Left voice channel (24/7 disabled).');
  } else {
    channelId = db.getPath('settings.voiceChannel');
  }
  if (channelId && client) {
    try {
      const channel = await client.channels.fetch(channelId);
      if (channel && channel.permissionOverwrites) {
        await channel.permissionOverwrites.edit(channel.guild.id, { Connect: null });
        logger.info('Unlocked voice channel.');
      }
    } catch (err) {
      logger.debug(`Could not unlock voice channel: ${err.message}`);
    }
  }
  db.setPath('settings.voiceChannel', null);
}

async function autoJoin(client) {
  const channelId = db.getPath('settings.voiceChannel');
  if (channelId) {
    try {
      const channel = await client.channels.fetch(channelId);
      if (channel && channel.isVoiceBased()) await joinChannel(client, channelId);
      else db.setPath('settings.voiceChannel', null);
    } catch {
      db.setPath('settings.voiceChannel', null);
    }
  }
  if (!watchdog) {
    watchdog = setInterval(async () => {
      try {
        const id = db.getPath('settings.voiceChannel');
        if (!id) return;
        const channel = await client.channels.fetch(id).catch(() => null);
        if (!channel || !channel.isVoiceBased()) return;
        const conn = getVoiceConnection(channel.guild.id);
        if (!conn || conn.state.status === VoiceConnectionStatus.Destroyed) {
          logger.warn('24/7 watchdog: bot is not in voice. Reconnecting...');
          const result = await joinChannel(client, id);
          if (!result) db.setPath('settings.voiceChannel', null);
        }
      } catch (err) {
        logger.debug(`24/7 watchdog check failed: ${err.message}`);
      }
    }, WATCHDOG_MS);
    watchdog.unref();
    if (channelId) logger.ok('24/7 voice presence enabled (auto-rejoin every 30s if dropped).');
  }
}

module.exports = { joinChannel, leaveChannel, autoJoin };
