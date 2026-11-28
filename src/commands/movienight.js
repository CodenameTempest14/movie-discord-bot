const { SlashCommandBuilder, ChannelType, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { findTagId, currentStatus, STATUS_NAMES } = require('../movie-logic');
const {
  pickRandom, pollAnswerText, pollNeedsEnding, parseWhen, REMINDER_LEAD_MS, formatScheduled,
  cancelCheck, scheduleLabel, formatCancelled, suggestWhen,
} = require('../movienight-logic');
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

// Every post of this server that is tagged To Watch, read in parallel (autocomplete must answer within 3 seconds).
async function listToWatch(client, db, guildId) {
  const rows = await Promise.all(
    db.listMovies(guildId).map(async (row) => {
      const thread = await client.channels.fetch(row.threadId).catch((err) => {
        if (err.code === 10003) db.removeMovieByThread(row.threadId);
        return null;
      });
      if (!thread?.isThread()) return null;
      const forum = thread.parent ?? (await client.channels.fetch(thread.parentId).catch(() => null));
      if (!forum) return null;
      const ids = Object.fromEntries(STATUS_NAMES.map((n) => [n, findTagId(forum.availableTags, n)]));
      return currentStatus(thread.appliedTags, ids) === 'To Watch' ? { threadId: thread.id, name: thread.name } : null;
    }),
  );
  return rows.filter(Boolean);
}

// Suggestions while typing an option (Discord shows at most 25, and wants an answer within 3 seconds):
//   schedule's `movie:`  -> To Watch titles that contain the typed text
//   cancel's `schedule:` -> this server's upcoming movie nights ("Title: date time"), read from the database only
async function autocomplete(interaction) {
  let choices = [];
  try {
    const focused = interaction.options.getFocused(true);
    const typed = focused.value.toLowerCase();
    if (focused.name === 'schedule') {
      const settings = interaction.client.db.getSettings(interaction.guildId);
      const timezone = settings?.timezone ?? 'UTC';
      choices = interaction.client.db
        .listUpcomingSchedules(interaction.guildId, Date.now())
        .map((s) => ({ name: scheduleLabel(s, timezone), value: String(s.id) }))
        .filter((c) => c.name.toLowerCase().includes(typed))
        .slice(0, 25);
    } else if (focused.name === 'when') {
      const timezone = interaction.client.db.getSettings(interaction.guildId)?.timezone;
      if (timezone) choices = suggestWhen(focused.value, timezone, Date.now());
    } else if (focused.name === 'movie') {
      const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('too slow')), 2500));
      const movies = await Promise.race([listToWatch(interaction.client, interaction.client.db, interaction.guildId), timeout]);
      choices = movies
        .filter((m) => m.name.toLowerCase().includes(typed))
        .sort((a, b) => a.name.localeCompare(b.name))
        .slice(0, 25)
        .map((m) => ({ name: m.name.slice(0, 100), value: m.threadId }));
    }
  } catch (err) {
    console.warn(`[warn] movie autocomplete: ${err.message}`);
  }
  await interaction.respond(choices).catch(() => {}); // the 3-second window may already be over
}

async function scheduleNight(interaction) {
  const db = interaction.client.db;
  const settings = db.getSettings(interaction.guildId);
  if (!settings) return reply(interaction, 'This server is not set up yet. An admin needs to run `/setup` first.');

  const allowed = canManageMovies({
    isAdministrator: interaction.memberPermissions.has('Administrator'),
    memberRoleIds: [...interaction.member.roles.cache.keys()],
    allowedRoleIds: settings.roleIds,
  });
  if (!allowed) return reply(interaction, 'Only admins and the roles chosen in `/setup` can schedule a movie night.');

  if (!settings.announceChannelId) {
    return reply(interaction, 'No announcement channel yet. An admin needs to run `/setup` with the `announce_channel` option.');
  }
  if (!settings.timezone) {
    return reply(interaction, 'No timezone yet. An admin needs to run `/setup` with the `timezone` option (for example `Asia/Manila`).');
  }
  const channel = await interaction.guild.channels.fetch(settings.announceChannelId).catch(() => null);
  if (!channel || !channel.isTextBased()) {
    return reply(interaction, 'The saved announcement channel no longer exists. An admin needs to run `/setup` again.');
  }
  const perms = channel.permissionsFor(interaction.guild.members.me);
  const missing = [
    ['ViewChannel', 'View Channel'],
    ['SendMessages', 'Send Messages'],
  ].filter(([flag]) => !perms.has(PermissionFlagsBits[flag])).map(([, label]) => `**${label}**`);
  if (missing.length) return reply(interaction, `The bot lacks these permissions in ${channel}: ${missing.join(', ')}.`);

  // `movie` should be a thread id picked from the autocomplete list; anything else (typed text) is refused.
  const picked = interaction.options.getString('movie', true).trim();
  const record = /^\d{15,25}$/.test(picked) ? db.findMovieByThread(picked) : null;
  if (!record || record.guildId !== interaction.guildId) {
    return reply(interaction, 'Pick a movie from the list that appears while you type in `movie:`. It must be a movie added with `/addmovie`.');
  }
  const thread = await interaction.client.channels.fetch(record.threadId).catch((err) => {
    if (err.code === 10003) db.removeMovieByThread(record.threadId);
    return null;
  });
  if (!thread?.isThread()) return reply(interaction, 'That movie\'s forum post no longer exists. Pick another movie.');

  const when = parseWhen(interaction.options.getString('when', true), settings.timezone, Date.now());
  if (!when.ok) return reply(interaction, when.error);

  const movie = { threadId: thread.id, name: thread.name };
  const remindAt = when.startsAt - REMINDER_LEAD_MS;
  const wantsReminder = remindAt > Date.now();

  await channel.send({
    content: formatScheduled({ movie, startsAt: when.startsAt, timezone: settings.timezone }),
    allowedMentions: { parse: [] },
  });
  // Saved only after the announcement went out, so a failed send leaves nothing half-done.
  db.addSchedule({
    guildId: interaction.guildId,
    channelId: channel.id,
    threadId: movie.threadId,
    name: movie.name,
    startsAt: when.startsAt,
    remindAt: wantsReminder ? remindAt : null,
  });
  const note = wantsReminder ? 'A reminder will be posted 1 hour before.' : 'It starts in less than an hour, so there is no separate reminder.';
  await reply(interaction, `Scheduled **${movie.name}** in ${channel}. ${note}`);
}

async function cancelNight(interaction) {
  const db = interaction.client.db;
  const settings = db.getSettings(interaction.guildId);
  if (!settings) return reply(interaction, 'This server is not set up yet. An admin needs to run `/setup` first.');

  const allowed = canManageMovies({
    isAdministrator: interaction.memberPermissions.has('Administrator'),
    memberRoleIds: [...interaction.member.roles.cache.keys()],
    allowedRoleIds: settings.roleIds,
  });
  if (!allowed) return reply(interaction, 'Only admins and the roles chosen in `/setup` can cancel a movie night.');

  // `schedule` is the id picked from the autocomplete list; typed text is refused.
  const picked = interaction.options.getString('schedule', true).trim();
  const schedule = /^\d{1,15}$/.test(picked) ? db.findSchedule(Number(picked)) : null;
  if (!schedule || schedule.guildId !== interaction.guildId) {
    return reply(interaction, 'Pick a movie night from the list that appears while you type in `schedule:`.');
  }
  const state = cancelCheck(schedule, Date.now());
  if (state === 'cancelled') return reply(interaction, 'That movie night was already cancelled.');
  if (state === 'started') return reply(interaction, 'That movie night has already started, so it cannot be cancelled.');

  const movie = { threadId: schedule.threadId, name: schedule.name };
  const channel = await interaction.client.channels.fetch(schedule.channelId).catch(() => null);
  let announced = false;
  if (channel) {
    try {
      await channel.send({ content: formatCancelled({ movie, startsAt: schedule.startsAt }), allowedMentions: { parse: [] } });
      announced = true;
    } catch (err) {
      // Nothing was cancelled yet, so the owner can fix the permission and try again.
      return reply(interaction, `I could not post in ${channel} (${err.message}), so nothing was cancelled. Check the bot's permissions there.`);
    }
  }
  db.cancelSchedule(schedule.id); // after the announcement, so a failed send leaves it uncancelled
  const timezone = settings.timezone ?? 'UTC';
  await reply(
    interaction,
    `Cancelled **${scheduleLabel(schedule, timezone)}**. No reminder will be sent.${announced ? '' : ' (The announcement channel no longer exists, so no note was posted.)'}`,
  );
}

module.exports = {
  autocomplete,
  data: new SlashCommandBuilder()
    .setName('movienight')
    .setDescription('Movie night tools')
    .setContexts(0) // guild only
    .addSubcommand((s) => s.setName('endpoll').setDescription('End the running movie night poll now and announce the winner (admins and the first /setup role)'))
    .addSubcommand((s) =>
      s
        .setName('schedule')
        .setDescription('Schedule a movie night: announces it now and posts a reminder 1 hour before')
        .addStringOption((o) => o.setName('movie').setDescription('A To Watch movie (pick from the list)').setRequired(true).setAutocomplete(true))
        .addStringOption((o) =>
          o.setName('when').setDescription('Start time in the server timezone: YYYY-MM-DD HH:MM (24-hour)').setRequired(true).setMinLength(16).setMaxLength(16).setAutocomplete(true),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('cancel')
        .setDescription('Cancel a scheduled movie night: stops its reminder and posts a note')
        .addStringOption((o) => o.setName('schedule').setDescription('The movie night to cancel (pick from the list)').setRequired(true).setAutocomplete(true)),
    )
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
    if (sub === 'schedule') return scheduleNight(interaction);
    if (sub === 'cancel') return cancelNight(interaction);
  },
};
