'use strict';

const { joinVoiceChannel, getVoiceConnection, VoiceConnectionStatus, entersState, createAudioPlayer, createAudioResource, AudioPlayerStatus, NoSubscriberBehavior, StreamType } = require('@discordjs/voice');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const exec = promisify(execFile);
const { db } = require('../database/store');
const logger = require('../utils/logger');
const path = require('node:path');

function ytdlpBinary() {
  if (process.env.YTDLP_PATH) return process.env.YTDLP_PATH;
  if (process.platform === 'win32') return path.join(process.cwd(), 'bin', 'yt-dlp.exe');
  return 'yt-dlp';
}
const YTDLP = ytdlpBinary();
const queues = new Map();

function getQueue(guildId) { return queues.get(guildId) || null; }

async function ytDlpAudio(query) {
  const { stdout } = await exec(YTDLP, ['--js-runtimes', 'node', '--default-search', 'ytsearch', '--no-playlist', '-f', 'bestaudio[ext=webm]/bestaudio', '--print', 'title', '--print', 'urls', query], { timeout: 60000 });
  const lines = stdout.trim().split(/\r?\n/).filter(Boolean);
  const title = lines[0] || 'Unknown';
  const url = lines[1];
  if (!url) throw new Error('Could not extract audio URL.');
  return { title, url };
}

async function resolveSong(query) {
  try {
    // If it's a URL, yt-dlp handles it; otherwise search.
    return await ytDlpAudio(query);
  } catch (err) {
    logger.error(`resolveSong failed: ${err.stack || err.message}`);
    throw err;
  }
}

async function playNext(guildId, textChannel) {
  const q = queues.get(guildId);
  if (!q || !q.songs.length) {
    if (q && q.proc) { try { q.proc.kill('SIGKILL'); } catch {} q.proc = null; }
    q && (q.playing = false);
    if (q && q.connection) {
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
  const os = require('node:os');
  const fsp = require('node:fs/promises');
  const path = require('node:path');
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'music-'));
  const filePath = path.join(tmpDir, 'audio.webm');
  try {
    // Kill any previous ffmpeg process.
    if (q.proc) { try { q.proc.kill('SIGKILL'); } catch {} q.proc = null; }
    // Download audio to a temp file via yt-dlp (handles headers/cookies).
    await exec(YTDLP, ['--js-runtimes', 'node', '--default-search', 'ytsearch', '--no-playlist', '-f', 'bestaudio[ext=webm]/bestaudio', '-o', filePath, song.query], { timeout: 120000 });
    const resource = createAudioResource(filePath);
    q.player.play(resource);
    if (textChannel) {
      textChannel.send({ content: `Now playing: **${song.title}**`, allowedMentions: { parse: [] } }).catch(() => {});
    }
    // Cleanup temp file after playback (best-effort).
    setTimeout(() => { fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {}); }, 300000);
  } catch (err) {
    logger.error(`Music play failed: ${err.stack || err.message}`);
    if (textChannel) textChannel.send({ content: `Command failed: ${err.message}`, allowedMentions: { parse: [] } }).catch(() => {});
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    q.playing = false;
    playNext(guildId, textChannel);
  }
}

async function ensureYtDlp() {
  try {
    await exec(YTDLP, ['--version'], { timeout: 10000 });
  } catch (err) {
    throw new Error('yt-dlp is not installed or not in PATH. On Linux run: pip install yt-dlp (or apt install yt-dlp). On Windows the bundled bin/yt-dlp.exe is used.');
  }
}

async function playSong(guild, voiceChannel, query, textChannel) {
  await ensureYtDlp();
  let q = queues.get(guild.id);
  if (!q) {
    let connection = getVoiceConnection(guild.id);
    if (!connection || connection.joinConfig.channelId !== voiceChannel.id) {
      if (connection) { try { connection.destroy(); } catch {} }
      // Ensure the bot can connect even if the channel is locked.
      try {
        await voiceChannel.permissionOverwrites.edit(voiceChannel.guild.members.me.id, { Connect: true, ViewChannel: true, Speak: true });
      } catch (e) {
        logger.debug(`Could not adjust voice permissions: ${e.message}`);
      }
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
  song.query = query;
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
  if (q.proc) { try { q.proc.kill('SIGKILL'); } catch {} q.proc = null; }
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