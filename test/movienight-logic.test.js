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

// ---- /movienight schedule: parsing `when`, the reminder rule, message texts (step 3) ----
const { parseWhen, reminderAction, REMINDER_LEAD_MS, formatScheduled, formatReminder } = require('../src/movienight-logic');

const NOW = Date.UTC(2026, 0, 1, 0, 0); // 2026-01-01 00:00 UTC

test('parseWhen: reads the time in the server timezone (Manila is UTC+8)', () => {
  assert.deepEqual(parseWhen('2026-12-25 20:00', 'Asia/Manila', NOW), { ok: true, startsAt: Date.UTC(2026, 11, 25, 12, 0) });
});

test('parseWhen: follows daylight saving time (New York winter UTC-5, summer UTC-4)', () => {
  assert.deepEqual(parseWhen('2026-12-25 20:00', 'America/New_York', NOW), { ok: true, startsAt: Date.UTC(2026, 11, 26, 1, 0) });
  assert.deepEqual(parseWhen('2026-07-04 20:00', 'America/New_York', NOW), { ok: true, startsAt: Date.UTC(2026, 6, 5, 0, 0) });
});

test('parseWhen: a clock time that does not exist (spring-forward gap) is refused', () => {
  const r = parseWhen('2027-03-14 02:30', 'America/New_York', NOW);
  assert.equal(r.ok, false);
  assert.match(r.error, /does not exist/);
});

test('parseWhen: a clock time that happens twice (fall-back) uses the first one', () => {
  // 2026-11-01 01:30 in New York is 05:30 UTC (still EDT) and again 06:30 UTC (EST). The first is taken.
  assert.deepEqual(parseWhen('2026-11-01 01:30', 'America/New_York', NOW), { ok: true, startsAt: Date.UTC(2026, 10, 1, 5, 30) });
});

test('parseWhen: wrong formats are refused with the expected format in the message', () => {
  const bads = ['', 'tomorrow', '2026-12-25', '2026-12-25 8:00', '2026/12/25 20:00', '2026-12-25T20:00', ' 2026-12-25 20:00', '2026-12-25 20:00 ', '2026-12-25 20:00:00'];
  for (const bad of bads) {
    const r = parseWhen(bad, 'Asia/Manila', NOW);
    assert.equal(r.ok, false, JSON.stringify(bad));
    assert.match(r.error, /YYYY-MM-DD HH:MM/);
  }
  assert.equal(parseWhen(undefined, 'Asia/Manila', NOW).ok, false);
});

test('parseWhen: impossible dates and times are refused', () => {
  const bads = ['2026-13-01 20:00', '2026-00-10 20:00', '2026-02-30 20:00', '2026-04-31 20:00', '2026-12-25 24:00', '2026-12-25 20:60', '2026-12-00 20:00'];
  for (const bad of bads) assert.equal(parseWhen(bad, 'Asia/Manila', NOW).ok, false, bad);
  assert.equal(parseWhen('2028-02-29 20:00', 'Asia/Manila', NOW).ok, true); // a real leap day
});

test('parseWhen: the time must be in the future, judged in real time (not by the clock text)', () => {
  const now = Date.UTC(2026, 5, 1, 12, 0); // 20:00 in Manila
  assert.equal(parseWhen('2026-06-01 20:00', 'Asia/Manila', now).ok, false); // exactly now
  assert.equal(parseWhen('2026-06-01 19:59', 'Asia/Manila', now).ok, false);
  assert.equal(parseWhen('2026-06-01 20:01', 'Asia/Manila', now).ok, true);
  assert.equal(parseWhen('2026-06-01 12:01', 'Asia/Manila', now).ok, false); // 12:01 Manila time is already past
  assert.match(parseWhen('2020-01-01 20:00', 'Asia/Manila', now).error, /future/);
});

test('reminderAction: wait before it is due, send from one hour before until the start, skip once started', () => {
  const startsAt = Date.UTC(2026, 11, 25, 12, 0);
  const remindAt = startsAt - REMINDER_LEAD_MS;
  assert.equal(REMINDER_LEAD_MS, 3_600_000);
  assert.equal(reminderAction({ startsAt, remindAt }, remindAt - 1), 'wait');
  assert.equal(reminderAction({ startsAt, remindAt }, remindAt), 'send');
  assert.equal(reminderAction({ startsAt, remindAt }, startsAt - 1), 'send'); // late, but the movie night has not started
  assert.equal(reminderAction({ startsAt, remindAt }, startsAt), 'skip');
  assert.equal(reminderAction({ startsAt, remindAt }, startsAt + 86_400_000), 'skip');
});

test('suggestWhen: with nothing typed, the next 7 evenings at 20:00 (today only if 20:00 is still ahead)', () => {
  const { suggestWhen } = require('../src/movienight-logic');
  const early = Date.UTC(2026, 10, 29, 2, 20); // 2026-11-29 10:20 in Manila
  const r = suggestWhen('', 'Asia/Manila', early);
  assert.equal(r.length, 7);
  assert.deepEqual(r[0], { name: 'Sun 2026-11-29 20:00', value: '2026-11-29 20:00' });
  assert.equal(r[6].value, '2026-12-05 20:00');
  const late = Date.UTC(2026, 10, 29, 13, 0); // 21:00 in Manila: today's 20:00 has passed
  const r2 = suggestWhen('', 'Asia/Manila', late);
  assert.equal(r2.length, 7);
  assert.equal(r2[0].value, '2026-11-30 20:00');
  assert.equal(r2[6].value, '2026-12-06 20:00');
});

test('suggestWhen: every suggestion is accepted by parseWhen', () => {
  const { suggestWhen } = require('../src/movienight-logic');
  const now = Date.UTC(2026, 10, 29, 2, 20);
  for (const tz of ['Asia/Manila', 'America/New_York', 'Pacific/Auckland']) {
    for (const s of suggestWhen('', tz, now)) assert.equal(parseWhen(s.value, tz, now).ok, true, `${tz} ${s.value}`);
  }
});

test('suggestWhen: typed text narrows the list', () => {
  const { suggestWhen } = require('../src/movienight-logic');
  const now = Date.UTC(2026, 10, 29, 2, 20);
  assert.deepEqual(suggestWhen('12-0', 'Asia/Manila', now).map((s) => s.value), ['2026-12-01 20:00', '2026-12-02 20:00', '2026-12-03 20:00', '2026-12-04 20:00', '2026-12-05 20:00']);
  assert.deepEqual(suggestWhen('zzz', 'Asia/Manila', now), []);
});

test('suggestWhen: a full date typed gets 18:00, 19:00, 20:00 and 21:00 on that date (past ones left out)', () => {
  const { suggestWhen } = require('../src/movienight-logic');
  const now = Date.UTC(2026, 10, 29, 2, 20);
  assert.deepEqual(suggestWhen('2026-12-10', 'Asia/Manila', now).map((s) => s.value),
    ['2026-12-10 18:00', '2026-12-10 19:00', '2026-12-10 20:00', '2026-12-10 21:00']);
  assert.deepEqual(suggestWhen(' 2026-12-10 ', 'Asia/Manila', now).length, 4); // spaces around are ignored
  const evening = Date.UTC(2026, 10, 29, 11, 30); // 19:30 in Manila
  assert.deepEqual(suggestWhen('2026-11-29', 'Asia/Manila', evening).map((s) => s.value), ['2026-11-29 20:00', '2026-11-29 21:00']);
  assert.deepEqual(suggestWhen('2020-01-01', 'Asia/Manila', now), []); // all in the past
  assert.deepEqual(suggestWhen('2026-02-30', 'Asia/Manila', now), []); // not a real date
});

test('suggestWhen: the evening hours on a daylight saving change day are all still offered', () => {
  const { suggestWhen } = require('../src/movienight-logic');
  const now = Date.UTC(2027, 2, 1);
  const values = suggestWhen('2027-03-14', 'America/New_York', now).map((s) => s.value);
  assert.deepEqual(values, ['2027-03-14 18:00', '2027-03-14 19:00', '2027-03-14 20:00', '2027-03-14 21:00']); // gap is 02:00-03:00 only
});

test('cancelCheck: only an upcoming, not yet cancelled movie night can be cancelled', () => {
  const { cancelCheck } = require('../src/movienight-logic');
  const s = { startsAt: 10_000, cancelled: false };
  assert.equal(cancelCheck(s, 9_999), 'ok');
  assert.equal(cancelCheck(s, 10_000), 'started');
  assert.equal(cancelCheck(s, 20_000), 'started');
  assert.equal(cancelCheck({ ...s, cancelled: true }, 5_000), 'cancelled');
});

test('scheduleLabel: title and the start in the server timezone, cut to 100 characters', () => {
  const { scheduleLabel } = require('../src/movienight-logic');
  const startsAt = Date.UTC(2026, 11, 25, 12, 0);
  assert.equal(scheduleLabel({ name: 'The Odyssey (2026)', startsAt }, 'Asia/Manila'), 'The Odyssey (2026): 2026-12-25 20:00');
  const long = scheduleLabel({ name: 'x'.repeat(200), startsAt }, 'Asia/Manila');
  assert.equal(long.length, 100);
  assert.ok(long.endsWith(': 2026-12-25 20:00'));
});

test('formatCancelled: names the movie, links the post and shows the time that was cancelled', () => {
  const { formatCancelled } = require('../src/movienight-logic');
  const startsAt = Date.UTC(2026, 11, 25, 12, 0);
  const text = formatCancelled({ movie: { threadId: '123', name: 'The Odyssey (2026)' }, startsAt });
  assert.ok(text.includes('cancelled'));
  assert.ok(text.includes('The Odyssey (2026)'));
  assert.ok(text.includes('<#123>'));
  assert.ok(text.includes(`<t:${startsAt / 1000}:F>`));
});

test('formatScheduled and formatReminder: show the post link and the time', () => {
  const startsAt = Date.UTC(2026, 11, 25, 12, 0);
  const movie = { threadId: '123', name: 'The Odyssey (2026)' };
  const a = formatScheduled({ movie, startsAt, timezone: 'Asia/Manila' });
  assert.ok(a.includes('<#123>'));
  assert.ok(a.includes('The Odyssey (2026)'));
  assert.ok(a.includes(`<t:${startsAt / 1000}:F>`)); // Discord shows this in each reader's own timezone
  assert.ok(a.includes('2026-12-25 20:00')); // the server timezone clock
  assert.ok(a.includes('Asia/Manila'));
  const r = formatReminder({ movie, startsAt });
  assert.ok(r.includes('<#123>'));
  assert.ok(r.includes(`<t:${startsAt / 1000}:R>`));
});
