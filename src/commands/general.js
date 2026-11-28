'use strict';

const { EmbedBuilder } = require('discord.js');
const { prefix } = require('../utils/settings');
const { COLORS } = require('../utils/embeds');
const { isAdmin } = require('../utils/permissions');

const MAX_FIELDS_PER_EMBED = 25;
const MAX_EMBEDS_PER_MESSAGE = 10;

function chunk(items, size) {
  const pages = [];
  for (let i = 0; i < items.length; i += size) pages.push(items.slice(i, i + size));
  return pages;
}

module.exports = [
  {
    name: 'help',
    description: 'Show all commands available to you',
    cooldown: 3,
    keepMs: 30000,
    run: async (ctx) => {
      const p = prefix();
      const admin = isAdmin(ctx.member);

      // The registry includes aliases pointing at the same command object.
      // List each command once, then paginate so no embed exceeds Discord's
      // 25-field limit.
      const seen = new Set();
      const fields = [];
      for (const command of ctx.registry.values()) {
        if (seen.has(command.name)) continue;
        seen.add(command.name);
        if (command.setup || (command.admin && !admin)) continue;
        fields.push({
          name: `${p}${command.name}`,
          value: `${command.description}${command.usage ? `\nUsage: \`${p}${command.usage}\`` : ''}`,
          inline: false,
        });
      }
      if (admin) {
        fields.push({
          name: 'Setup (Admin role)',
          value: '.setprefix, .autorole, .welcome, .logs, .antispam, .antilink\nSlash: /add emo, /remove emo, /reset emo, /list emo',
          inline: false,
        });
      }

      const pages = chunk(fields, MAX_FIELDS_PER_EMBED).slice(0, MAX_EMBEDS_PER_MESSAGE);
      const embeds = pages.map((page, index) => {
        const embed = new EmbedBuilder()
          .setColor(COLORS.info)
          .setTimestamp();
        if (index === 0) {
          embed
            .setTitle('Glory • Help')
            .setDescription(`Prefix: \`${p}\` • Mention me (@Glory) instead • Reply to a member's message to target them.`);
        } else {
          embed.setTitle(`Glory • Help (${index + 1}/${pages.length})`);
        }
        embed.addFields(page);
        return embed;
      });

      return ctx.reply({ embeds });
    },
  },
  {
    name: 'a',
    description: 'Show a member avatar',
    usage: 'a [@member]',
    cooldown: 10,
    keepMs: 15000,
    run: async (ctx) => {
      const target = ctx.message.reference
        ? (await ctx.resolve()).member || ctx.member
        : ctx.args[0]
          ? (await ctx.resolve()).member || ctx.member
          : ctx.member;
      const user = target.user || target;
      const url = user.displayAvatarURL({ size: 4096, forceStatic: false });
      const embed = new EmbedBuilder()
        .setTitle(`${user.tag} • Avatar`)
        .setColor(COLORS.info)
        .setImage(url);
      return ctx.reply({ embeds: [embed] });
    },
  },
];
