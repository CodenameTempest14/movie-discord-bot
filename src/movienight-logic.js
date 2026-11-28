// Pure helpers for movie night (no Discord, no network) so they can be tested.

// True for a timezone name the runtime knows (IANA names such as "America/New_York"). Spaces around it are not accepted.
function isValidTimezone(tz) {
  if (typeof tz !== 'string' || tz === '' || tz !== tz.trim() || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

// Up to n items in random order (Fisher-Yates shuffle, then take the first n). The input is not modified.
// `random` is a parameter so tests can give it fixed numbers.
function pickRandom(items, n, random = Math.random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, Math.max(0, n));
}

const POLL_ANSWER_MAX = 55; // Discord's limit for one poll answer

// Poll answer text, cut with "..." if it is longer than Discord allows.
function pollAnswerText(text) {
  return text.length > POLL_ANSWER_MAX ? `${text.slice(0, POLL_ANSWER_MAX - 3)}...` : text;
}

// answers: [{ key, votes }]. Returns the keys with the most votes. A tie returns all tied keys (the owner chose
// "announce a tie", no random pick). Nobody voting means no winners.
function tallyPoll(answers) {
  const total = answers.reduce((sum, a) => sum + a.votes, 0);
  const topVotes = answers.reduce((max, a) => Math.max(max, a.votes), 0);
  if (topVotes === 0) return { total: 0, topVotes: 0, winners: [] };
  return { total, topVotes, winners: answers.filter((a) => a.votes === topVotes).map((a) => a.key) };
}

// The message posted when a poll ends. winners: [{ threadId, name }] (already looked up from the keys).
function formatPollResult({ winners, topVotes, total }) {
  if (winners.length === 0) return '🍿 The movie night poll ended with no votes, so there is no winner.';
  const plural = (n) => `${n} vote${n === 1 ? '' : 's'}`;
  if (winners.length === 1) {
    return `🍿 The movie night poll has ended! Winner: **${winners[0].name}** (<#${winners[0].threadId}>) with ${topVotes} of ${plural(total)}.`;
  }
  const list = winners.map((w) => `• **${w.name}** (<#${w.threadId}>)`).join('\n');
  return `🍿 The movie night poll ended in a tie! ${winners.length} movies got ${plural(topVotes)} each:\n${list}`;
}

// True if /movienight endpoll should actually tell Discord to end this poll. Not when the results are already final,
// and not when the poll's own end time has passed: discord.js refuses to end such a poll (it throws PollAlreadyExpired)
// even though Discord may still be counting, and the normal check will announce it once Discord is done.
function pollNeedsEnding({ resultsFinalized, expiresTimestamp }, nowMs) {
  if (resultsFinalized) return false;
  return expiresTimestamp === null || nowMs <= expiresTimestamp;
}

// ---- /movienight schedule ----

const REMINDER_LEAD_MS = 60 * 60 * 1000; // the reminder goes out this long before the movie night
const WHEN_FORMAT = 'YYYY-MM-DD HH:MM';

// The wall-clock time in `timezone` at the instant `utcMs`, as "YYYY-MM-DD HH:MM" plus the same time read as if it were UTC.
function clockIn(timezone, utcMs) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: timezone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).formatToParts(utcMs).map((p) => [p.type, p.value]),
  );
  return {
    text: `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`,
    asUtc: Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute),
  };
}

// How far the timezone is ahead of UTC at that instant, in ms (Manila: +8 hours).
const offsetAt = (timezone, utcMs) => clockIn(timezone, Math.floor(utcMs / 60_000) * 60_000).asUtc - Math.floor(utcMs / 60_000) * 60_000;

// Reads "YYYY-MM-DD HH:MM" as a clock time in `timezone` and returns the real instant (ms since 1970, UTC).
// Strict: exact format, a real calendar date, a clock time that exists in that timezone, and in the future.
// A clock time that happens twice (daylight saving ends) uses the first one.
function parseWhen(text, timezone, nowMs) {
  const wrongFormat = { ok: false, error: `Use the format ${WHEN_FORMAT} (24-hour clock), for example 2026-12-25 20:00.` };
  const m = typeof text === 'string' ? /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(text) : null;
  if (!m) return wrongFormat;
  const [year, month, day, hour, minute] = m.slice(1).map(Number);
  const asIfUtc = Date.UTC(year, month - 1, day, hour, minute);
  const check = new Date(asIfUtc);
  // Date.UTC rolls impossible values over (Feb 30 becomes Mar 2), so compare the parts back.
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day
    || check.getUTCHours() !== hour || check.getUTCMinutes() !== minute) {
    return { ok: false, error: `That date or time does not exist. Use the format ${WHEN_FORMAT}.` };
  }
  // The offset can differ before and after a daylight saving change, so try both nearby offsets and keep the ones that fit.
  const offsets = new Set([offsetAt(timezone, asIfUtc - 86_400_000), offsetAt(timezone, asIfUtc + 86_400_000)]);
  const fits = [...offsets].map((o) => asIfUtc - o).filter((t) => offsetAt(timezone, t) === asIfUtc - t).sort((a, b) => a - b);
  if (fits.length === 0) {
    return { ok: false, error: `${text} does not exist in ${timezone} (the clocks skip it when daylight saving starts). Pick another time.` };
  }
  if (fits[0] <= nowMs) return { ok: false, error: `That time is not in the future (the server timezone is ${timezone}).` };
  return { ok: true, startsAt: fits[0] };
}

// What to do with a stored reminder at time `nowMs`: 'wait' (not due yet), 'send', or 'skip' (the movie night already started).
function reminderAction({ startsAt, remindAt }, nowMs) {
  if (nowMs >= startsAt) return 'skip';
  return nowMs >= remindAt ? 'send' : 'wait';
}

// Announcement posted when a movie night is scheduled. <t:...:F> is shown by Discord in each reader's own timezone.
function formatScheduled({ movie, startsAt, timezone }) {
  return `🎬 Movie night is scheduled! **${movie.name}** (<#${movie.threadId}>)\n`
    + `When: <t:${startsAt / 1000}:F> (<t:${startsAt / 1000}:R>)\n`
    + `Server time: ${clockIn(timezone, startsAt).text} (${timezone})`;
}

function formatReminder({ movie, startsAt }) {
  return `⏰ Movie night starts <t:${startsAt / 1000}:R>! Tonight's movie: **${movie.name}** (<#${movie.threadId}>)`;
}

// Posted instead of a reminder when the bot was offline until after the movie night had started.
function formatSkippedReminder({ movie }) {
  return `(Reminder skipped: the bot was offline and the movie night for **${movie.name}** (<#${movie.threadId}>) has already started.)`;
}

// Can this movie night be cancelled? 'ok', 'started' (its start time has passed) or 'cancelled' (already cancelled).
function cancelCheck({ startsAt, cancelled }, nowMs) {
  if (cancelled) return 'cancelled';
  return nowMs >= startsAt ? 'started' : 'ok';
}

// Text for the cancel list: "Title: YYYY-MM-DD HH:MM" in the server timezone. Discord allows 100 characters per choice,
// so a long title is cut (with "...") and the time always stays.
function scheduleLabel({ name, startsAt }, timezone) {
  const suffix = `: ${clockIn(timezone, startsAt).text}`;
  const room = 100 - suffix.length;
  const title = name.length > room ? `${name.slice(0, room - 3)}...` : name;
  return title + suffix;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// Suggestions for the `when:` option: [{ name, value }] where value is "YYYY-MM-DD HH:MM" in the server timezone.
// Nothing typed or partial text: the next 7 evenings at 20:00, narrowed by what was typed (today only if 20:00 is still
// ahead). A full date "YYYY-MM-DD": that date at 18:00-21:00. Only times parseWhen accepts are offered, so the
// suggestions are never in the past or in a daylight saving gap. They are only help; the sent value is parsed again.
function suggestWhen(typed, timezone, nowMs) {
  const text = String(typed ?? '').trim();
  const accepts = (value) => parseWhen(value, timezone, nowMs).ok;
  const label = (value) => {
    const [y, m, d] = value.slice(0, 10).split('-').map(Number);
    return { name: `${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${value}`, value };
  };

  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return ['18:00', '19:00', '20:00', '21:00'].map((t) => `${text} ${t}`).filter(accepts).map(label);
  }
  const [y, m, d] = clockIn(timezone, nowMs).text.slice(0, 10).split('-').map(Number); // today's date in the server timezone
  const evenings = [];
  for (let day = 0; evenings.length < 7 && day < 14; day++) {
    const date = new Date(Date.UTC(y, m - 1, d + day)).toISOString().slice(0, 10);
    if (accepts(`${date} 20:00`)) evenings.push(`${date} 20:00`);
  }
  return evenings.filter((v) => v.includes(text)).map(label);
}

function formatCancelled({ movie, startsAt }) {
  return `❌ The movie night for **${movie.name}** (<#${movie.threadId}>) on <t:${startsAt / 1000}:F> has been cancelled.`;
}

module.exports = {
  isValidTimezone, pickRandom, pollAnswerText, tallyPoll, formatPollResult, pollNeedsEnding,
  REMINDER_LEAD_MS, parseWhen, reminderAction, formatScheduled, formatReminder, formatSkippedReminder,
  cancelCheck, scheduleLabel, formatCancelled, suggestWhen,
};
