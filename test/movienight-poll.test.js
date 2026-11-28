const test = require('node:test');
const assert = require('node:assert/strict');
const { checkPolls } = require('../src/movienight-poll');

// A fake Discord channel. Like discord.js, messages.fetch takes ONE argument: an id (returns a CACHED, stale copy)
// or { message: id, force: true } (asks Discord again). A second argument is ignored, exactly like the real thing.
// The stale copy still says the poll is running; the real one says it is finished.
function fakeWorld({ finalized = true } = {}) {
  const sent = [];
  const closed = [];
  const stale = { poll: { resultsFinalized: false, answers: new Map() } };
  const fresh = {
    poll: {
      resultsFinalized: finalized,
      answers: new Map([[1, { voteCount: 2 }], [2, { voteCount: 0 }]]),
    },
  };
  const channel = {
    messages: { fetch: async (options) => (typeof options === 'object' && options.force ? fresh : stale) },
    send: async (msg) => void sent.push(msg),
  };
  const client = { channels: { fetch: async () => channel } };
  const poll = {
    guildId: 'g1',
    channelId: 'c1',
    messageId: 'm1',
    endsAt: Date.now(),
    options: [{ threadId: 't1', name: 'The Odyssey (2026)' }, { threadId: 't2', name: 'The Sixth Sense (1999)' }],
  };
  const db = { listOpenPolls: () => [poll], closePoll: (id) => void closed.push(id) };
  return { client, db, sent, closed };
}

test('checkPolls: announces the winner of a finished poll even when the cached message is stale', async () => {
  const { client, db, sent, closed } = fakeWorld();
  await checkPolls(client, db);
  assert.equal(sent.length, 1);
  assert.match(sent[0].content, /The Odyssey \(2026\)/);
  assert.match(sent[0].content, /2 of 2 votes/);
  assert.deepEqual(closed, ['m1']);
});

test('checkPolls: a network call that never finishes cannot block the next check', async () => {
  const hung = fakeWorld();
  hung.client.channels.fetch = () => new Promise(() => {}); // never answers, like a stalled connection
  await checkPolls(hung.client, hung.db, Date.now(), { stepTimeoutMs: 50 }); // must give up instead of waiting forever
  assert.equal(hung.sent.length, 0);

  const ok = fakeWorld(); // the next check, with a working connection, must still run and announce
  await checkPolls(ok.client, ok.db);
  assert.equal(ok.sent.length, 1);
});

test('checkPolls: a poll Discord has not finalized yet is left open and nothing is sent', async () => {
  const { client, db, sent, closed } = fakeWorld({ finalized: false });
  await checkPolls(client, db);
  assert.equal(sent.length, 0);
  assert.deepEqual(closed, []);
});
