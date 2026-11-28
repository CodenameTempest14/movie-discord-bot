// Storage with Node's built-in SQLite. Only IDs are stored (never TMDB data), because TMDB's terms limit caching.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DEFAULT_PATH = path.join(__dirname, '..', 'data', 'bot.sqlite');

function openDb(file = DEFAULT_PATH) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE IF NOT EXISTS guild_settings (
      guild_id         TEXT PRIMARY KEY,
      forum_channel_id TEXT NOT NULL,
      role_ids         TEXT NOT NULL DEFAULT '[]'
    );
    CREATE TABLE IF NOT EXISTS meta (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS api_usage (
      api   TEXT NOT NULL,
      day   TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (api, day)
    );
    CREATE TABLE IF NOT EXISTS movies (
      guild_id  TEXT NOT NULL,
      tmdb_id   INTEGER NOT NULL,
      thread_id TEXT NOT NULL UNIQUE,
      PRIMARY KEY (guild_id, tmdb_id)
    );
    -- Movie night polls. options is a JSON list [{threadId, name}] in the same order as the poll's answers.
    -- open = 1 until the result has been announced.
    CREATE TABLE IF NOT EXISTS polls (
      message_id TEXT PRIMARY KEY,
      guild_id   TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      ends_at    INTEGER NOT NULL,
      options    TEXT NOT NULL,
      open       INTEGER NOT NULL DEFAULT 1
    );
    -- Scheduled movie nights. remind_at is NULL when no reminder is wanted; reminded = 1 once it was sent or skipped.
    CREATE TABLE IF NOT EXISTS schedules (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id   TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      thread_id  TEXT NOT NULL,
      name       TEXT NOT NULL,
      starts_at  INTEGER NOT NULL,
      remind_at  INTEGER,
      reminded   INTEGER NOT NULL DEFAULT 0,
      cancelled  INTEGER NOT NULL DEFAULT 0
    );
  `);

  // Upgrade a database made before movie night: add the new columns if they are missing (existing rows keep their data).
  const settingsColumns = db.prepare('PRAGMA table_info(guild_settings)').all().map((c) => c.name);
  if (!settingsColumns.includes('announce_channel_id')) db.exec('ALTER TABLE guild_settings ADD COLUMN announce_channel_id TEXT');
  if (!settingsColumns.includes('timezone')) db.exec('ALTER TABLE guild_settings ADD COLUMN timezone TEXT');

  const scheduleColumns = db.prepare('PRAGMA table_info(schedules)').all().map((c) => c.name);
  if (!scheduleColumns.includes('cancelled')) db.exec('ALTER TABLE schedules ADD COLUMN cancelled INTEGER NOT NULL DEFAULT 0');

  const getSettingsStmt = db.prepare('SELECT * FROM guild_settings WHERE guild_id = ?');
  // Only fills in the values that are given (null keeps what is already stored).
  const saveMovieNightStmt = db.prepare(`
    UPDATE guild_settings
    SET announce_channel_id = COALESCE(?, announce_channel_id), timezone = COALESCE(?, timezone)
    WHERE guild_id = ?
  `);
  const saveSettingsStmt = db.prepare(`
    INSERT INTO guild_settings (guild_id, forum_channel_id, role_ids) VALUES (?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET forum_channel_id = excluded.forum_channel_id, role_ids = excluded.role_ids
  `);
  const addMovieStmt = db.prepare('INSERT INTO movies (guild_id, tmdb_id, thread_id) VALUES (?, ?, ?)');
  const byTmdbStmt = db.prepare('SELECT * FROM movies WHERE guild_id = ? AND tmdb_id = ?');
  const byThreadStmt = db.prepare('SELECT * FROM movies WHERE thread_id = ?');

  const listAllStmt = db.prepare('SELECT * FROM movies');
  const listGuildStmt = db.prepare('SELECT * FROM movies WHERE guild_id = ?');
  const removeStmt = db.prepare('DELETE FROM movies WHERE thread_id = ?');
  const getMetaStmt = db.prepare('SELECT value FROM meta WHERE key = ?');
  const setMetaStmt = db.prepare(
    'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  );
  const bumpUsageStmt = db.prepare(
    'INSERT INTO api_usage (api, day, count) VALUES (?, ?, 1) ON CONFLICT(api, day) DO UPDATE SET count = count + 1',
  );
  const getUsageStmt = db.prepare('SELECT count FROM api_usage WHERE api = ? AND day = ?');

  const addPollStmt = db.prepare(
    'INSERT INTO polls (message_id, guild_id, channel_id, ends_at, options) VALUES (?, ?, ?, ?, ?)',
  );
  const openPollsStmt = db.prepare('SELECT * FROM polls WHERE open = 1 ORDER BY ends_at');
  const openPollGuildStmt = db.prepare('SELECT * FROM polls WHERE open = 1 AND guild_id = ?');
  const closePollStmt = db.prepare('UPDATE polls SET open = 0 WHERE message_id = ? AND open = 1');
  const pollRow = (r) =>
    r
      ? { guildId: r.guild_id, channelId: r.channel_id, messageId: r.message_id, endsAt: r.ends_at, options: JSON.parse(r.options) }
      : null;

  const addScheduleStmt = db.prepare(
    'INSERT INTO schedules (guild_id, channel_id, thread_id, name, starts_at, remind_at) VALUES (?, ?, ?, ?, ?, ?)',
  );
  const dueStmt = db.prepare(
    'SELECT * FROM schedules WHERE reminded = 0 AND cancelled = 0 AND remind_at IS NOT NULL AND remind_at <= ? ORDER BY remind_at',
  );
  const markRemindedStmt = db.prepare('UPDATE schedules SET reminded = 1 WHERE id = ? AND reminded = 0');
  const cancelScheduleStmt = db.prepare('UPDATE schedules SET cancelled = 1 WHERE id = ? AND cancelled = 0');
  const findScheduleStmt = db.prepare('SELECT * FROM schedules WHERE id = ?');
  const upcomingStmt = db.prepare('SELECT * FROM schedules WHERE guild_id = ? AND cancelled = 0 AND starts_at > ? ORDER BY starts_at');
  const scheduleRow = (r) => ({
    id: r.id, guildId: r.guild_id, channelId: r.channel_id, threadId: r.thread_id, name: r.name,
    startsAt: r.starts_at, remindAt: r.remind_at, cancelled: r.cancelled === 1,
  });

  const movieRow = (r) => (r ? { guildId: r.guild_id, tmdbId: r.tmdb_id, threadId: r.thread_id } : null);

  return {
    close: () => db.close(),
    getSettings(guildId) {
      const r = getSettingsStmt.get(guildId);
      return r
        ? {
            guildId: r.guild_id,
            forumChannelId: r.forum_channel_id,
            roleIds: JSON.parse(r.role_ids),
            announceChannelId: r.announce_channel_id ?? null,
            timezone: r.timezone ?? null,
          }
        : null;
    },
    // Movie night settings. Returns false if the server has not run /setup yet (nothing to attach them to).
    saveMovieNightSettings(guildId, { announceChannelId = null, timezone = null }) {
      return saveMovieNightStmt.run(announceChannelId, timezone, guildId).changes > 0;
    },
    saveSettings(guildId, { forumChannelId, roleIds }) {
      saveSettingsStmt.run(guildId, forumChannelId, JSON.stringify(roleIds));
    },
    // Returns false if this movie (or forum post) is already recorded.
    addMovie({ guildId, tmdbId, threadId }) {
      try {
        addMovieStmt.run(guildId, tmdbId, threadId);
        return true;
      } catch (err) {
        if (/UNIQUE|constraint/i.test(err.message)) return false;
        throw err;
      }
    },
    findMovieByTmdb: (guildId, tmdbId) => movieRow(byTmdbStmt.get(guildId, tmdbId)),
    findMovieByThread: (threadId) => movieRow(byThreadStmt.get(threadId)),
    listMovies: (guildId) => (guildId ? listGuildStmt.all(guildId) : listAllStmt.all()).map(movieRow),
    removeMovieByThread: (threadId) => void removeStmt.run(threadId),
    addPoll: ({ guildId, channelId, messageId, endsAt, options }) =>
      void addPollStmt.run(messageId, guildId, channelId, endsAt, JSON.stringify(options)),
    listOpenPolls: () => openPollsStmt.all().map(pollRow),
    findOpenPoll: (guildId) => pollRow(openPollGuildStmt.get(guildId)),
    // True only for the call that actually closed it, so two checks racing cannot both announce the result.
    closePoll: (messageId) => closePollStmt.run(messageId).changes > 0,
    // Returns the new schedule's id. remindAt null = no reminder.
    addSchedule: ({ guildId, channelId, threadId, name, startsAt, remindAt }) =>
      Number(addScheduleStmt.run(guildId, channelId, threadId, name, startsAt, remindAt).lastInsertRowid),
    listDueReminders: (now) => dueStmt.all(now).map(scheduleRow),
    // True only for the call that actually marked it, so two checks racing cannot both send the reminder.
    markReminded: (id) => markRemindedStmt.run(id).changes > 0,
    findSchedule: (id) => {
      const r = findScheduleStmt.get(id);
      return r ? scheduleRow(r) : null;
    },
    // This server's movie nights that have not started and are not cancelled, soonest first.
    listUpcomingSchedules: (guildId, now) => upcomingStmt.all(guildId, now).map(scheduleRow),
    // True only for the call that actually cancelled it. Also stops its reminder.
    cancelSchedule: (id) => cancelScheduleStmt.run(id).changes > 0,
    getMeta: (key) => getMetaStmt.get(key)?.value ?? null,
    setMeta: (key, value) => void setMetaStmt.run(key, String(value)),
    // Our own count of API requests per UTC day (the APIs do not report remaining quota).
    recordApiCall: (api, day) => void bumpUsageStmt.run(api, day),
    getApiUsage: (api, day) => getUsageStmt.get(api, day)?.count ?? 0,
  };
}

module.exports = { openDb };
