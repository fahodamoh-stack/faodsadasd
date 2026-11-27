'use strict';

const { PermissionFlagsBits } = require('discord.js');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const execFileAsync = promisify(execFile);

// Simple FIFO queue so heavy conversions run one at a time.
const queue = [];
let processing = false;

async function processQueue() {
  if (processing) return;
  processing = true;
  while (queue.length) {
    const task = queue.shift();
    try { await task(); } catch (err) { /* logged inside */ }
  }
  processing = false;
}

function enqueue(task) {
  queue.push(task);
  processQueue();
}

async function download(url, dest) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const buf = Buffer.from(await res.arrayBuffer());
  await fsp.writeFile(dest, buf);
  return buf;
}

function ffmpegConvert(input, output) {
  return execFileAsync('ffmpeg', [
    '-y', '-i', input,
    '-vf', 'fps=12,scale=480:-1:flags=lanczos',
    '-loop', '0',
    output,
  ], { timeout: 120_000 });
}

async function handleDownload(ctx) {
  const ref = ctx.message.reference;
  if (!ref || !ref.messageId) return ctx.reply('Invalid command usage!');
  let replied;
  try { replied = await ctx.message.channel.messages.fetch(ref.messageId); }
  catch { return ctx.reply('Command failed: message not found.'); }

  const att = replied.attachments && replied.attachments.first ? replied.attachments.first() : null;
  const sticker = replied.stickers && replied.stickers.first ? replied.stickers.first() : null;

  let url = null, name = 'file', isVideo = false;
  if (att) {
    url = att.url; name = att.name || 'file';
    isVideo = (att.contentType || '').startsWith('video/');
  } else if (sticker) {
    url = sticker.url; name = `${sticker.name || 'sticker'}.png`;
  }
  if (!url) return ctx.reply('Invalid command usage!');

  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Download failed (${res.status})`);
    const buf = Buffer.from(await res.arrayBuffer());
    await ctx.channel.send({ files: [{ attachment: buf, name }], allowedMentions: { parse: [] } });
  } catch (err) {
    return ctx.reply(`Command failed: ${err.message}`);
  }
  return null;
}

async function handleGif(ctx) {
  const ref = ctx.message.reference;
  if (!ref || !ref.messageId) return ctx.reply('Invalid command usage!');
  let replied;
  try { replied = await ctx.message.channel.messages.fetch(ref.messageId); }
  catch { return ctx.reply('Command failed: message not found.'); }

  const att = replied.attachments && replied.attachments.first ? replied.attachments.first() : null;
  if (!att) return ctx.reply('Invalid command usage!');

  const url = att.url;
  const ext = (att.name || '').split('.').pop().toLowerCase();
  const isVideo = (att.contentType || '').startsWith('video/') || ['mp4','mov','webm','avi','mkv'].includes(ext);
  const isImage = (att.contentType || '').startsWith('image/') || ['png','jpg','jpeg','webp','gif'].includes(ext);
  if (!isVideo && !isImage) return ctx.reply('Invalid command usage!');

  const waitMsg = await ctx.reply('Processing...');

  enqueue(async () => {
    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'gif-'));
    const inputPath = path.join(tmpDir, `input.${ext || (isVideo ? 'mp4' : 'png')}`);
    const outputPath = path.join(tmpDir, 'output.gif');
    try {
      await download(url, inputPath);
      await ffmpegConvert(inputPath, outputPath);
      const buf = await fsp.readFile(outputPath);
      await ctx.channel.send({ files: [{ attachment: buf, name: 'output.gif' }], allowedMentions: { parse: [] } });
    } catch (err) {
      await ctx.channel.send({ content: `Command failed: ${err.message}`, allowedMentions: { parse: [] } }).catch(() => {});
    } finally {
      await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
      if (waitMsg && waitMsg.deletable) await waitMsg.delete().catch(() => {});
    }
  });

  return null;
}

module.exports = [
  {
    name: 'd',
    description: 'Download replied image/sticker/gif/video',
    usage: 'd',
    admin: true,
    deleteImmediately: true,
    noSuccessReaction: true,
    run: handleDownload,
  },
  {
    name: 'gif',
    description: 'Convert replied image/video to a GIF',
    usage: 'gif',
    admin: true,
    deleteImmediately: true,
    noSuccessReaction: true,
    run: handleGif,
  },
];
