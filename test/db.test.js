const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { canManageMovies } = require('../src/permissions');

const fresh = () => openDb(':memory:');

test('settings: none until /setup runs', () => {
  assert.equal(fresh().getSettings('g1'), null);
});

test('settings: save and read back, including roles', () => {
  const db = fresh();
  db.saveSettings('g1', { forumChannelId: 'c1', roleIds: ['r1', 'r2'] });
  assert.deepEqual(db.getSettings('g1'), {
    guildId: 'g1',
    forumChannelId: 'c1',
    roleIds: ['r1', 'r2'],
    announceChannelId: null,
    timezone: null,
  });
});

test('movie night settings: stored per server, other settings untouched', () => {
  const db = fresh();
  db.saveSettings('g1', { forumChannelId: 'c1', roleIds: ['r1'] });
  assert.equal(db.saveMovieNightSettings('g1', { announceChannelId: 'a1', timezone: 'America/New_York' }), true);
  assert.deepEqual(db.getSettings('g1'), {
    guildId: 'g1',
    forumChannelId: 'c1',
    roleIds: ['r1'],
    announceChannelId: 'a1',
    timezone: 'America/New_York',
  });
});

test('movie night settings: setting one value keeps the other', () => {
  const db = fresh();
  db.saveSettings('g1', { forumChannelId: 'c1', roleIds: [] });
  db.saveMovieNightSettings('g1', { announceChannelId: 'a1' });
  db.saveMovieNightSettings('g1', { timezone: 'Europe/London' });
  const s = db.getSettings('g1');
  assert.equal(s.announceChannelId, 'a1');
  assert.equal(s.timezone, 'Europe/London');
});

test('movie night settings: saving the forum again keeps them', () => {
  const db = fresh();
  db.saveSettings('g1', { forumChannelId: 'c1', roleIds: [] });
  db.saveMovieNightSettings('g1', { announceChannelId: 'a1', timezone: 'Europe/London' });
  db.saveSettings('g1', { forumChannelId: 'c2', roleIds: ['r9'] });
  const s = db.getSettings('g1');
  assert.equal(s.forumChannelId, 'c2');
  assert.equal(s.announceChannelId, 'a1');
  assert.equal(s.timezone, 'Europe/London');
});

test('movie night settings: need /setup first (returns false when the server has no settings)', () => {
  const db = fresh();
  assert.equal(db.saveMovieNightSettings('g1', { timezone: 'Europe/London' }), false);
  assert.equal(db.getSettings('g1'), null);
});

test('opening an old database (no movie night columns) upgrades it without losing data', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { DatabaseSync } = require('node:sqlite');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'botdb-'));
  const file = path.join(dir, 'old.sqlite');
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE guild_settings (guild_id TEXT PRIMARY KEY, forum_channel_id TEXT NOT NULL, role_ids TEXT NOT NULL DEFAULT '[]');
            INSERT INTO guild_settings VALUES ('g1', 'c1', '["r1"]');`);
  old.close();
  const db = openDb(file);
  assert.deepEqual(db.getSettings('g1'), {
    guildId: 'g1',
    forumChannelId: 'c1',
    roleIds: ['r1'],
    announceChannelId: null,
    timezone: null,
  });
  assert.equal(db.saveMovieNightSettings('g1', { timezone: 'Europe/London' }), true);
  db.close(); // Windows cannot delete an open SQLite file
  fs.rmSync(dir, { recursive: true, force: true });
});

test('settings: saving again replaces the old values (upsert)', () => {
  const db = fresh();
  db.saveSettings('g1', { forumChannelId: 'c1', roleIds: ['r1'] });
  db.saveSettings('g1', { forumChannelId: 'c2', roleIds: [] });
  assert.deepEqual(db.getSettings('g1'), {
    guildId: 'g1',
    forumChannelId: 'c2',
    roleIds: [],
    announceChannelId: null,
    timezone: null,
  });
});

test('settings: servers are independent', () => {
  const db = fresh();
  db.saveSettings('g1', { forumChannelId: 'c1', roleIds: [] });
  assert.equal(db.getSettings('g2'), null);
});

test('movies: add and find by TMDB id within a server', () => {
  const db = fresh();
  assert.equal(db.addMovie({ guildId: 'g1', tmdbId: 872585, threadId: 't1' }), true);
  assert.deepEqual(db.findMovieByTmdb('g1', 872585), { guildId: 'g1', tmdbId: 872585, threadId: 't1' });
  assert.equal(db.findMovieByTmdb('g2', 872585), null);
});

test('movies: the same movie cannot be added twice to one server', () => {
  const db = fresh();
  assert.equal(db.addMovie({ guildId: 'g1', tmdbId: 1, threadId: 't1' }), true);
  assert.equal(db.addMovie({ guildId: 'g1', tmdbId: 1, threadId: 't2' }), false);
  assert.equal(db.findMovieByTmdb('g1', 1).threadId, 't1');
});

test('movies: the same movie can be in two different servers', () => {
  const db = fresh();
  assert.equal(db.addMovie({ guildId: 'g1', tmdbId: 1, threadId: 't1' }), true);
  assert.equal(db.addMovie({ guildId: 'g2', tmdbId: 1, threadId: 't2' }), true);
});

test('movies: look up by forum post (thread) id', () => {
  const db = fresh();
  db.addMovie({ guildId: 'g1', tmdbId: 5, threadId: 't9' });
  assert.equal(db.findMovieByThread('t9').tmdbId, 5);
  assert.equal(db.findMovieByThread('nope'), null);
});

const poll = (over = {}) => ({
  guildId: 'g1',
  channelId: 'c1',
  messageId: 'm1',
  endsAt: 1_000_000,
  options: [
    { threadId: 't1', name: 'A (2000)' },
    { threadId: 't2', name: 'B (2001)' },
  ],
  ...over,
});

test('polls: a saved poll is listed as open, with its options in order', () => {
  const db = fresh();
  db.addPoll(poll());
  assert.deepEqual(db.listOpenPolls(), [poll()]);
});

test('polls: closing returns true once, then false (so a result is never announced twice)', () => {
  const db = fresh();
  db.addPoll(poll());
  assert.equal(db.closePoll('m1'), true);
  assert.equal(db.closePoll('m1'), false);
  assert.deepEqual(db.listOpenPolls(), []);
});

test('polls: closing an unknown poll returns false', () => {
  assert.equal(fresh().closePoll('nope'), false);
});

test('polls: only the open ones are listed, and each server keeps its own', () => {
  const db = fresh();
  db.addPoll(poll({ messageId: 'm1' }));
  db.addPoll(poll({ messageId: 'm2', guildId: 'g2' }));
  db.closePoll('m1');
  assert.deepEqual(db.listOpenPolls().map((p) => p.messageId), ['m2']);
});

test('polls: finding the open poll of a server (one at a time)', () => {
  const db = fresh();
  assert.equal(db.findOpenPoll('g1'), null);
  db.addPoll(poll());
  assert.equal(db.findOpenPoll('g1').messageId, 'm1');
  assert.equal(db.findOpenPoll('g2'), null);
});

test('permissions: administrators are always allowed', () => {
  assert.equal(canManageMovies({ isAdministrator: true, memberRoleIds: [], allowedRoleIds: [] }), true);
});

test('permissions: a member with an allowed role is allowed', () => {
  assert.equal(canManageMovies({ isAdministrator: false, memberRoleIds: ['x', 'r2'], allowedRoleIds: ['r1', 'r2'] }), true);
});

test('permissions: other members are not allowed', () => {
  assert.equal(canManageMovies({ isAdministrator: false, memberRoleIds: ['x'], allowedRoleIds: ['r1', 'r2'] }), false);
});

const { canEndPoll } = require('../src/permissions');

test('canEndPoll: administrators always may', () => {
  assert.equal(canEndPoll({ isAdministrator: true, memberRoleIds: [], allowedRoleIds: ['r1', 'r2'] }), true);
  assert.equal(canEndPoll({ isAdministrator: true, memberRoleIds: [], allowedRoleIds: [] }), true);
});

test('canEndPoll: a member with the FIRST allowed role (role1) may', () => {
  assert.equal(canEndPoll({ isAdministrator: false, memberRoleIds: ['x', 'r1'], allowedRoleIds: ['r1', 'r2'] }), true);
});

test('canEndPoll: a member with only the second allowed role (role2) may not', () => {
  assert.equal(canEndPoll({ isAdministrator: false, memberRoleIds: ['r2'], allowedRoleIds: ['r1', 'r2'] }), false);
});

test('canEndPoll: other members may not, and no saved roles means only administrators', () => {
  assert.equal(canEndPoll({ isAdministrator: false, memberRoleIds: ['x'], allowedRoleIds: ['r1', 'r2'] }), false);
  assert.equal(canEndPoll({ isAdministrator: false, memberRoleIds: ['x'], allowedRoleIds: [] }), false);
});

test('permissions: no allowed roles configured means only administrators', () => {
  assert.equal(canManageMovies({ isAdministrator: false, memberRoleIds: ['x'], allowedRoleIds: [] }), false);
});

// ---- schedules (movie night schedule + reminder, step 3) ----
const night = (over = {}) => ({
  guildId: 'g1', channelId: 'c1', threadId: 't1', name: 'The Odyssey (2026)',
  startsAt: 10_000_000, remindAt: 10_000_000 - 3_600_000, ...over,
});

test('schedules: a reminder is due only once remind_at has passed', () => {
  const db = fresh();
  db.addSchedule(night());
  assert.deepEqual(db.listDueReminders(night().remindAt - 1), []);
  const due = db.listDueReminders(night().remindAt);
  assert.equal(due.length, 1);
  assert.equal(due[0].threadId, 't1');
  assert.equal(due[0].name, 'The Odyssey (2026)');
  assert.equal(due[0].startsAt, 10_000_000);
  assert.equal(due[0].remindAt, 10_000_000 - 3_600_000);
  assert.equal(due[0].channelId, 'c1');
});

test('schedules: markReminded removes it from the due list, and only the first call returns true', () => {
  const db = fresh();
  const id = db.addSchedule(night());
  assert.equal(typeof id, 'number');
  assert.equal(db.markReminded(id), true);
  assert.equal(db.markReminded(id), false);
  assert.deepEqual(db.listDueReminders(Number.MAX_SAFE_INTEGER), []);
});

test('schedules: a movie night with no reminder (remindAt null) is never listed as due', () => {
  const db = fresh();
  db.addSchedule(night({ remindAt: null }));
  assert.deepEqual(db.listDueReminders(Number.MAX_SAFE_INTEGER), []);
});

test('schedules: cancelSchedule stops the reminder, and only the first call returns true', () => {
  const db = fresh();
  const id = db.addSchedule(night());
  assert.equal(db.cancelSchedule(id), true);
  assert.equal(db.cancelSchedule(id), false);
  assert.deepEqual(db.listDueReminders(Number.MAX_SAFE_INTEGER), []);
  assert.equal(db.findSchedule(id).cancelled, true);
});

test('schedules: listUpcomingSchedules shows this server\'s not-started, not-cancelled nights, soonest first', () => {
  const db = fresh();
  db.addSchedule(night({ threadId: 'later', startsAt: 5000 }));
  db.addSchedule(night({ threadId: 'soon', startsAt: 3000 }));
  db.addSchedule(night({ threadId: 'past', startsAt: 900 }));
  db.addSchedule(night({ threadId: 'other-server', guildId: 'g2', startsAt: 4000 }));
  const cancelledId = db.addSchedule(night({ threadId: 'cancelled', startsAt: 4000 }));
  db.cancelSchedule(cancelledId);
  assert.deepEqual(db.listUpcomingSchedules('g1', 1000).map((s) => s.threadId), ['soon', 'later']);
});

test('schedules: findSchedule returns null for an unknown id', () => {
  assert.equal(fresh().findSchedule(999), null);
});

test('schedules: a database made before cancel existed gets the new column and keeps its rows', () => {
  const os = require('node:os');
  const path = require('node:path');
  const fs = require('node:fs');
  const { DatabaseSync } = require('node:sqlite');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'botdb-')), 'old.sqlite');
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE schedules (id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, channel_id TEXT NOT NULL,
    thread_id TEXT NOT NULL, name TEXT NOT NULL, starts_at INTEGER NOT NULL, remind_at INTEGER, reminded INTEGER NOT NULL DEFAULT 0);
    INSERT INTO schedules (guild_id, channel_id, thread_id, name, starts_at, remind_at) VALUES ('g1','c1','t1','Old night',9000,100);`);
  old.close();
  const db = openDb(file);
  assert.equal(db.findSchedule(1).name, 'Old night');
  assert.equal(db.findSchedule(1).cancelled, false);
  assert.equal(db.cancelSchedule(1), true);
  db.close();
});

test('schedules: due ones come oldest first and several can exist at once', () => {
  const db = fresh();
  db.addSchedule(night({ threadId: 'late', remindAt: 200 }));
  db.addSchedule(night({ threadId: 'early', remindAt: 100 }));
  assert.deepEqual(db.listDueReminders(1000).map((s) => s.threadId), ['early', 'late']);
});
