const { SlashCommandBuilder, ChannelType, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { findTagId, currentStatus, STATUS_NAMES } = require('../movie-logic');
const { pickRandom, pollAnswerText, pollNeedsEnding } = require('../movienight-logic');
const { canManageMovies, canEndPoll } = require('../permissions');
const { checkPolls } = require('../movienight-poll');

const reply = (interaction, content) => interaction.editReply({ content, allowedMentions: { parse: [] } });

// Go through the server's movie posts in random order and keep the first `count` that are tagged To Watch.
// Posts that were deleted are forgotten; posts that cannot be read are skipped.
async function pickToWatch(client, db, guildId, count) {
  const shuffled = pickRandom(db.listMovies(guildId), Infinity);
  const picked = [];
  for (const row of shuffled) {
    if (picked.length >= count) break;
    const thread = await client.channels.fetch(row.threadId).catch((err) => {
      if (err.code === 10003) db.removeMovieByThread(row.threadId);
      return null;
    });
    if (!thread?.isThread()) continue;
    const forum = thread.parent ?? (await client.channels.fetch(thread.parentId));
    const ids = Object.fromEntries(STATUS_NAMES.map((n) => [n, findTagId(forum.availableTags, n)]));
    if (currentStatus(thread.appliedTags, ids) === 'To Watch') picked.push({ threadId: thread.id, name: thread.name });
  }
  return picked;
}

async function startPoll(interaction) {
  const db = interaction.client.db;
  const settings = db.getSettings(interaction.guildId);
  if (!settings) return reply(interaction, 'This server is not set up yet. An admin needs to run `/setup` first.');

  const allowed = canManageMovies({
    isAdministrator: interaction.memberPermissions.has('Administrator'),
    memberRoleIds: [...interaction.member.roles.cache.keys()],
    allowedRoleIds: settings.roleIds,
  });
  if (!allowed) return reply(interaction, 'Only admins and the roles chosen in `/setup` can start a movie night poll.');

  if (!settings.announceChannelId) {
    return reply(interaction, 'No announcement channel yet. An admin needs to run `/setup` with the `announce_channel` option.');
  }
  const channel = await interaction.guild.channels.fetch(settings.announceChannelId).catch(() => null);
  if (!channel || !channel.isTextBased()) {
    return reply(interaction, 'The saved announcement channel no longer exists. An admin needs to run `/setup` again.');
  }
  const perms = channel.permissionsFor(interaction.guild.members.me);
  const missing = [
    ['ViewChannel', 'View Channel'],
    ['SendMessages', 'Send Messages'],
    ['SendPolls', 'Create Polls'],
  ].filter(([flag]) => !perms.has(PermissionFlagsBits[flag])).map(([, label]) => `**${label}**`);
  if (missing.length) return reply(interaction, `The bot lacks these permissions in ${channel}: ${missing.join(', ')}.`);

  // One poll at a time per server, so the channel is not flooded and results stay clear.
  const running = db.findOpenPoll(interaction.guildId);
  if (running) {
    return reply(interaction, `A movie night poll is already running: https://discord.com/channels/${running.guildId}/${running.channelId}/${running.messageId}`);
  }

  const count = interaction.options.getInteger('count') ?? 4;
  const hours = interaction.options.getInteger('hours') ?? 24;

  const movies = await pickToWatch(interaction.client, db, interaction.guildId, count);
  if (movies.length < 2) {
    return reply(interaction, `I need at least 2 movies tagged **To Watch** for a poll, and found ${movies.length}. Add more with \`/addmovie\`.`);
  }

  const message = await channel.send({
    poll: {
      question: { text: '🍿 What should we watch for movie night?' },
      answers: movies.map((m) => ({ text: pollAnswerText(m.name) })),
      duration: hours,
      allowMultiselect: false,
    },
  });

  db.addPoll({
    guildId: interaction.guildId,
    channelId: channel.id,
    messageId: message.id,
    endsAt: message.poll.expiresTimestamp ?? Date.now() + hours * 3_600_000,
    options: movies,
  });
  await reply(interaction, `Poll started in ${channel} with ${movies.length} movies. It ends in ${hours} hour${hours === 1 ? '' : 's'}: ${message.url}`);
}

async function endPoll(interaction) {
  const db = interaction.client.db;
  const settings = db.getSettings(interaction.guildId);
  if (!settings) return reply(interaction, 'This server is not set up yet. An admin needs to run `/setup` first.');

  const allowed = canEndPoll({
    isAdministrator: interaction.memberPermissions.has('Administrator'),
    memberRoleIds: [...interaction.member.roles.cache.keys()],
    allowedRoleIds: settings.roleIds,
  });
  if (!allowed) return reply(interaction, 'Only admins and the first role chosen in `/setup` can end a poll early.');

  const poll = db.findOpenPoll(interaction.guildId);
  if (!poll) return reply(interaction, 'There is no running movie night poll.');

  const channel = await interaction.client.channels.fetch(poll.channelId).catch(() => null);
  // force: true asks Discord for the current message instead of discord.js's cached copy.
  const message = channel ? await channel.messages.fetch({ message: poll.messageId, force: true }).catch(() => null) : null;
  if (!message?.poll) {
    db.closePoll(poll.messageId); // the poll message is gone, so stop tracking it
    return reply(interaction, 'That poll message no longer exists, so I stopped tracking it.');
  }

  // A poll that already ran out of time only needs its result announced.
  if (pollNeedsEnding(message.poll, Date.now())) await message.poll.end();
  await reply(interaction, 'Poll ended. The winner will be announced in the poll channel in a moment.');

  // Announce straight away; if Discord is still counting, the once-a-minute check does it.
  await checkPolls(interaction.client, db);
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('movienight')
    .setDescription('Movie night tools')
    .setContexts(0) // guild only
    .addSubcommand((s) => s.setName('endpoll').setDescription('End the running movie night poll now and announce the winner (admins and the first /setup role)'))
    .addSubcommand((s) =>
      s
        .setName('poll')
        .setDescription('Start a poll between random To Watch movies in the announcement channel')
        .addIntegerOption((o) => o.setName('count').setDescription('How many movies in the poll (2-5, default 4)').setMinValue(2).setMaxValue(5))
        .addIntegerOption((o) => o.setName('hours').setDescription('How long the poll lasts in hours (1-168, default 24)').setMinValue(1).setMaxValue(168)),
    ),
  async execute(interaction) {
    // Acknowledge first (Discord allows only 3 seconds); picking movies can be slow.
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const sub = interaction.options.getSubcommand();
    if (sub === 'poll') return startPoll(interaction);
    if (sub === 'endpoll') return endPoll(interaction);
  },
};
