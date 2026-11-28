const test = require('node:test');
const assert = require('node:assert/strict');
const { isValidTimezone } = require('../src/movienight-logic');

test('isValidTimezone: real IANA names are accepted', () => {
  assert.equal(isValidTimezone('America/New_York'), true);
  assert.equal(isValidTimezone('Europe/London'), true);
  assert.equal(isValidTimezone('Asia/Manila'), true);
  assert.equal(isValidTimezone('UTC'), true);
});

test('isValidTimezone: made-up names, blanks and non-strings are rejected', () => {
  assert.equal(isValidTimezone('Mars/Base'), false);
  assert.equal(isValidTimezone('New York'), false);
  assert.equal(isValidTimezone(''), false);
  assert.equal(isValidTimezone('   '), false);
  assert.equal(isValidTimezone(null), false);
  assert.equal(isValidTimezone(undefined), false);
  assert.equal(isValidTimezone(123), false);
  assert.equal(isValidTimezone('x'.repeat(100)), false);
});

test('isValidTimezone: surrounding spaces are not silently accepted', () => {
  assert.equal(isValidTimezone(' UTC '), false);
});

const { pickRandom, pollAnswerText, tallyPoll, formatPollResult } = require('../src/movienight-logic');

// A fake "random" that walks through fixed numbers, so shuffles are predictable.
const fixedRandom = (...values) => {
  let i = 0;
  return () => values[i++ % values.length];
};

test('pickRandom: returns n different items and leaves the input alone', () => {
  const input = ['a', 'b', 'c', 'd', 'e'];
  const picked = pickRandom(input, 3, fixedRandom(0.1, 0.5, 0.9));
  assert.equal(picked.length, 3);
  assert.equal(new Set(picked).size, 3);
  assert.ok(picked.every((p) => input.includes(p)));
  assert.deepEqual(input, ['a', 'b', 'c', 'd', 'e']);
});

test('pickRandom: asking for more than exist gives all of them; zero or bad n gives none', () => {
  assert.equal(pickRandom(['a', 'b'], 5).length, 2);
  assert.deepEqual(pickRandom(['a', 'b'], 0), []);
  assert.deepEqual(pickRandom([], 3), []);
});

test('pickRandom: different random values give different orders', () => {
  const input = [1, 2, 3, 4, 5, 6];
  const a = pickRandom(input, 6, fixedRandom(0, 0, 0, 0, 0));
  const b = pickRandom(input, 6, fixedRandom(0.99, 0.99, 0.99, 0.99, 0.99));
  assert.notDeepEqual(a, b);
});

test('pollAnswerText: short text is kept, long text is cut to 55 characters with "..."', () => {
  assert.equal(pollAnswerText('Inception (2010)'), 'Inception (2010)');
  const cut = pollAnswerText('A'.repeat(80));
  assert.equal(cut.length, 55);
  assert.ok(cut.endsWith('...'));
});

test('tallyPoll: the answer with the most votes wins', () => {
  const r = tallyPoll([
    { key: 'a', votes: 2 },
    { key: 'b', votes: 5 },
    { key: 'c', votes: 1 },
  ]);
  assert.deepEqual(r, { total: 8, topVotes: 5, winners: ['b'] });
});

test('tallyPoll: a tie returns every tied answer (no random pick)', () => {
  const r = tallyPoll([
    { key: 'a', votes: 3 },
    { key: 'b', votes: 3 },
    { key: 'c', votes: 1 },
  ]);
  assert.deepEqual(r.winners, ['a', 'b']);
  assert.equal(r.topVotes, 3);
});

test('tallyPoll: nobody voted means no winners', () => {
  assert.deepEqual(tallyPoll([{ key: 'a', votes: 0 }, { key: 'b', votes: 0 }]), { total: 0, topVotes: 0, winners: [] });
  assert.deepEqual(tallyPoll([]), { total: 0, topVotes: 0, winners: [] });
});

test('formatPollResult: single winner names the movie, link and votes', () => {
  const text = formatPollResult({ winners: [{ threadId: '111', name: 'Inception (2010)' }], topVotes: 5, total: 8 });
  assert.match(text, /Inception \(2010\)/);
  assert.match(text, /<#111>/);
  assert.match(text, /5 of 8 votes/);
});

test('formatPollResult: a tie says tie and lists all the tied movies', () => {
  const text = formatPollResult({
    winners: [{ threadId: '1', name: 'A (2000)' }, { threadId: '2', name: 'B (2001)' }],
    topVotes: 3,
    total: 7,
  });
  assert.match(text, /tie/i);
  assert.match(text, /<#1>/);
  assert.match(text, /<#2>/);
});

test('formatPollResult: no votes says so', () => {
  assert.match(formatPollResult({ winners: [], topVotes: 0, total: 0 }), /no votes/i);
});

const { pollNeedsEnding } = require('../src/movienight-logic');

test('pollNeedsEnding: a poll still inside its time needs ending', () => {
  assert.equal(pollNeedsEnding({ resultsFinalized: false, expiresTimestamp: 2000 }, 1000), true);
});

test('pollNeedsEnding: a finalized poll does not', () => {
  assert.equal(pollNeedsEnding({ resultsFinalized: true, expiresTimestamp: 2000 }, 1000), false);
});

test('pollNeedsEnding: a poll past its end time does not (discord.js refuses, Discord is just still counting)', () => {
  assert.equal(pollNeedsEnding({ resultsFinalized: false, expiresTimestamp: 2000 }, 3000), false);
});

test('pollNeedsEnding: no known end time still needs ending', () => {
  assert.equal(pollNeedsEnding({ resultsFinalized: false, expiresTimestamp: null }, 3000), true);
});

test('formatPollResult: 1 vote uses the singular', () => {
  assert.match(formatPollResult({ winners: [{ threadId: '1', name: 'A' }], topVotes: 1, total: 1 }), /1 of 1 vote\b/);
});
