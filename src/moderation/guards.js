'use strict';

const { PermissionFlagsBits } = require('discord.js');
const { config } = require('../utils/config');
const { isAdmin, hasRole, botHas } = require('../utils/permissions');
const { antilinkEnabled, antispamEnabled } = require('../utils/settings');
const { logEvent } = require('../logs');
const { COLORS } = require('../utils/embeds');
const logger = require('../utils/logger');

const LINK_RE = /(?:https?:\/\/|www\.|discord(?:app)?\.com\/invite|discord\.gg\/|\.gg\/)/i;
const history = new Map();

async function deleteAndWarn(message, text) {
  if (message.deletable) await message.delete().catch(() => {});
  try {
    const warning = await message.channel.send({
      content: text,
      allowedMentions: { parse: [] },
    });
    setTimeout(() => warning.delete().catch(() => {}), 6000).unref();
  } catch (err) {
    logger.debug(`Could not send guard warning: ${err.message}`);
  }
}

async function checkAntiLink(message) {
  if (!antilinkEnabled() || !message.guild || message.author.bot) return false;
  const member = message.member;
  if (isAdmin(member) || hasRole(member, config.roles.linkAllowed)) return false;
  if (!LINK_RE.test(message.content || '')) return false;

  await deleteAndWarn(message, 'Links are not allowed here!');
  await logEvent(message.client, 'AntiLink Triggered', [
    { name: 'Member', value: `${message.author} (\`${message.author.id}\`)` },
    { name: 'Channel', value: `<#${message.channel.id}>` },
    { name: 'Content', value: (message.content || '').slice(0, 1024) },
  ], COLORS.warn);
  return true;
}

function countMentions(content) {
  const ping = content.match(/<@[!&]?\d+>/g) || [];
  const mass = content.match(/@(?:everyone|here)\b/gi) || [];
  return ping.length + mass.length;
}

async function checkAntiSpam(message) {
  if (!antispamEnabled() || !message.guild || message.author.bot) return false;
  const member = message.member;
  if (isAdmin(member) || hasRole(member, config.roles.support)) return false;

  const cfg = config.antispam;
  const now = Date.now();
  const userId = message.author.id;
  const entries = (history.get(userId) || []).filter((e) => now - e.at <= cfg.windowMs);
  const mentions = countMentions(message.content || '');
  entries.push({ at: now, content: message.content, mentions });

  const repeats = entries.filter((e) => e.content === message.content && message.content.length > 0).length;
  const mentionBurst = entries.reduce((sum, e) => sum + e.mentions, 0);
  const spam = repeats >= cfg.maxMessages || mentionBurst >= cfg.maxMentions || mentions >= cfg.maxMentions;

  if (!spam) {
    history.set(userId, entries.slice(-cfg.maxMessages * 2));
    return false;
  }

  history.delete(userId);
  if (message.deletable) await message.delete().catch(() => {});

  let timedOut = false;
  const seconds = Number(cfg.timeoutSeconds) || 60;
  if (member && botHas(message.guild, message.channel, PermissionFlagsBits.ModerateMembers)) {
    timedOut = await member.timeout(seconds * 1000, 'AntiSpam protection').then(() => true).catch(() => false);
  }

  await logEvent(message.client, 'AntiSpam Triggered', [
    { name: 'Member', value: `${message.author} (\`${userId}\`)` },
    { name: 'Channel', value: `<#${message.channel.id}>` },
    { name: 'Reason', value: repeats >= cfg.maxMessages ? 'Repeated messages' : 'Mention spam' },
    { name: 'Action', value: timedOut ? `Message deleted + ${seconds}s timeout` : 'Message deleted' },
  ], COLORS.warn);
  return true;
}

setInterval(() => {
  const now = Date.now();
  const windowMs = config.antispam.windowMs || 4000;
  for (const [id, entries] of history) {
    const fresh = entries.filter((e) => now - e.at <= windowMs);
    if (!fresh.length) history.delete(id);
    else history.set(id, fresh);
  }
}, 60_000).unref();

module.exports = { checkAntiLink, checkAntiSpam, LINK_RE };
