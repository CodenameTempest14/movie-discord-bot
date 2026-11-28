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

module.exports = { isValidTimezone, pickRandom, pollAnswerText, tallyPoll, formatPollResult, pollNeedsEnding };
