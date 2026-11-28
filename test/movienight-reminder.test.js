const test = require('node:test');
const assert = require('node:assert/strict');
const { checkReminders } = require('../src/movienight-reminder');

const HOUR = 3_600_000;
const START = Date.UTC(2026, 11, 25, 12, 0);

// A fake Discord world: client.channels.fetch gives one channel that records what the bot sends.
function fakeWorld(schedule, { sendFails = false } = {}) {
  const sent = [];
  const marked = [];
  const channel = {
    send: async (msg) => {
      if (sendFails) throw new Error('Missing Permissions');
      sent.push(msg);
    },
  };
  const client = { channels: { fetch: async () => channel } };
  const row = { id: 7, guildId: 'g1', channelId: 'c1', threadId: 't1', name: 'The Odyssey (2026)', startsAt: START, remindAt: START - HOUR, ...schedule };
  const db = {
    listDueReminders: (now) => (row.remindAt <= now && !marked.includes(row.id) ? [row] : []),
    markReminded: (id) => {
      if (marked.includes(id)) return false;
      marked.push(id);
      return true;
    },
  };
  return { client, db, sent, marked };
}

test('checkReminders: sends the reminder when it is due and marks it done', async () => {
  const { client, db, sent, marked } = fakeWorld();
  await checkReminders(client, db, START - HOUR + 1000);
  assert.equal(sent.length, 1);
  assert.ok(sent[0].content.includes('<#t1>'));
  assert.ok(sent[0].content.includes(`<t:${START / 1000}:R>`));
  assert.deepEqual(marked, [7]);
});

test('checkReminders: nothing is sent before it is due', async () => {
  const { client, db, sent, marked } = fakeWorld();
  await checkReminders(client, db, START - HOUR - 1000);
  assert.equal(sent.length, 0);
  assert.deepEqual(marked, []);
});

test('checkReminders: after downtime, a late reminder is still sent if the movie night has not started', async () => {
  const { client, db, sent } = fakeWorld();
  await checkReminders(client, db, START - 60_000); // bot was off until one minute before the start
  assert.equal(sent.length, 1);
  assert.ok(!/skipped/i.test(sent[0].content));
});

test('checkReminders: after downtime, if the movie night already started the reminder is skipped with a note', async () => {
  const { client, db, sent, marked } = fakeWorld();
  await checkReminders(client, db, START + 5 * 60_000);
  assert.equal(sent.length, 1);
  assert.match(sent[0].content, /skipped/i);
  assert.ok(sent[0].content.includes('<#t1>'));
  assert.deepEqual(marked, [7]); // not retried forever
});

test('checkReminders: a failed send is retried at the next check (not marked done)', async () => {
  const failing = fakeWorld({}, { sendFails: true });
  await checkReminders(failing.client, failing.db, START - HOUR + 1000);
  assert.deepEqual(failing.marked, []);
});

test('checkReminders: a Discord call that never answers cannot block the next check', async () => {
  const hung = fakeWorld();
  hung.client.channels.fetch = () => new Promise(() => {});
  await checkReminders(hung.client, hung.db, START - HOUR + 1000, { stepTimeoutMs: 50 });
  assert.equal(hung.sent.length, 0);
  const ok = fakeWorld();
  await checkReminders(ok.client, ok.db, START - HOUR + 1000);
  assert.equal(ok.sent.length, 1);
});

test('checkReminders: a deleted announcement channel stops the reminder instead of retrying forever', async () => {
  const { client, db, sent, marked } = fakeWorld();
  client.channels.fetch = async () => {
    const err = new Error('Unknown Channel');
    err.code = 10003;
    throw err;
  };
  await checkReminders(client, db, START - HOUR + 1000);
  assert.equal(sent.length, 0);
  assert.deepEqual(marked, [7]);
});
