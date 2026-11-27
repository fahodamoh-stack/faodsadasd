'use strict';

const { joinVoiceChannel, getVoiceConnection, VoiceConnectionStatus, entersState, createAudioPlayer, createAudioResource, AudioPlayerStatus, NoSubscriberBehavior } = require('@discordjs/voice');
const play = require('play-dl');
const { db } = require('../database/store');
const logger = require('../utils/logger');

const queues = new Map();

function getQueue(guildId) { return queues.get(guildId) || null; }

async function resolveSong(query) {
  try {
    if (play.yt_validate(query) === 'video') {
      const info = await play.video_info(query);
      return { title: info.video_details.title, url: info.video_details.url, thumbnail: info.video_details.thumbnails?.[0]?.url };
    }
    // search
    const results = await play.search(query, { limit: 1 });
    if (!results || !results.length) return null;
    const v = results[0];
    return { title: v.title, url: v.url, thumbnail: v.thumbnails?.[0]?.url };
  } catch (err) {
    logger.error(`resolveSong failed: ${err.stack || err.message}`);
    throw err;
  }
}

async function playNext(guildId, textChannel) {
  const q = queues.get(guildId);
  if (!q || !q.songs.length) {
    q && (q.playing = false);
    if (q && q.connection) {
      // leave after a short idle
      setTimeout(() => {
        const cur = queues.get(guildId);
        if (cur && !cur.playing && !cur.songs.length) {
          try { cur.connection.destroy(); } catch {}
          queues.delete(guildId);
        }
      }, 60_000);
    }
    return;
  }
  const song = q.songs.shift();
  q.playing = true;
  try {
    const stream = await play.stream(song.url);
    const resource = createAudioResource(stream.stream, { inputType: stream.type });
    q.player.play(resource);
    if (textChannel) {
      textChannel.send({ content: `Now playing: **${song.title}**`, allowedMentions: { parse: [] } }).catch(() => {});
    }
  } catch (err) {
    logger.error(`Music play failed: ${err.message}`);
    if (textChannel) textChannel.send({ content: `Command failed: ${err.message}`, allowedMentions: { parse: [] } }).catch(() => {});
    q.playing = false;
    playNext(guildId, textChannel);
  }
}

async function playSong(guild, voiceChannel, query, textChannel) {
  let q = queues.get(guild.id);
  if (!q) {
    // Reuse an existing voice connection if the bot is already in this guild.
    let connection = getVoiceConnection(guild.id);
    if (!connection || connection.joinConfig.channelId !== voiceChannel.id) {
      if (connection) { try { connection.destroy(); } catch {} }
      connection = joinVoiceChannel({
        channelId: voiceChannel.id,
        guildId: guild.id,
        adapterCreator: guild.voiceAdapterCreator,
        selfDeaf: true,
        selfMute: false,
      });
      try {
        await entersState(connection, VoiceConnectionStatus.Ready, 30_000);
      } catch (err) {
        try { connection.destroy(); } catch {}
        throw new Error('Voice connection timed out. Check bot permissions (Connect/Speak) in the voice channel.');
      }
    }
    const player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Pause } });
    connection.subscribe(player);
    player.on(AudioPlayerStatus.Idle, () => playNext(guild.id, textChannel));
    player.on('error', (err) => { logger.error(`Audio player error: ${err.message}`); playNext(guild.id, textChannel); });
    q = { connection, player, songs: [], playing: false, textChannel };
    queues.set(guild.id, q);
  }
  q.textChannel = textChannel || q.textChannel;

  const song = await resolveSong(query);
  if (!song) {
    if (textChannel) textChannel.send({ content: 'Invalid command usage!', allowedMentions: { parse: [] } }).catch(() => {});
    return;
  }
  q.songs.push(song);
  if (textChannel) textChannel.send({ content: `Queued: **${song.title}** (position ${q.songs.length})`, allowedMentions: { parse: [] } }).catch(() => {});
  if (!q.playing) playNext(guild.id, textChannel);
}

function skip(guildId) {
  const q = queues.get(guildId);
  if (!q) return false;
  q.player.stop();
  return true;
}

function stop(guildId) {
  const q = queues.get(guildId);
  if (!q) return false;
  q.songs = [];
  q.player.stop();
  try { q.connection.destroy(); } catch {}
  queues.delete(guildId);
  return true;
}

function queueList(guildId) {
  const q = queues.get(guildId);
  if (!q) return 'No music playing.';
  const lines = q.songs.map((s, i) => `${i + 1}. ${s.title}`);
  return lines.length ? lines.join('\n') : 'Queue is empty.';
}

module.exports = { play: playSong, skip, stop, queueList, getQueue };