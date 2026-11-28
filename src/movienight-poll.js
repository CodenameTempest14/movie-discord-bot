// Finishes movie night polls: when Discord has finalized a poll, announce the winner (or the tie) in the same channel.
// The poll itself is a native Discord poll; Discord counts the votes and ends it. We only read the result.
const { tallyPoll, formatPollResult } = require('./movienight-logic');

const UNKNOWN_CHANNEL = 10003;
const UNKNOWN_MESSAGE = 10008;
const LATE_MS = 10 * 60 * 1000; // announced this long after the poll ended = the bot was probably off

const STEP_TIMEOUT_MS = 30_000; // one poll's check (a few Discord calls) must finish within this

let running = false;

// Gives up on a promise after `ms`. Without this, a Discord call that never answers (a stalled connection) would
// leave `running` stuck on true and every later check would be skipped until the bot restarts.
function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${ms / 1000}s`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Checks every open poll once. Safe to call often: polls that are still running are left alone.
async function checkPolls(client, db, now = Date.now(), { stepTimeoutMs = STEP_TIMEOUT_MS } = {}) {
  if (running) return;
  running = true;
  try {
    for (const poll of db.listOpenPolls()) {
      try {
        await withTimeout(checkOne(client, db, poll, now), stepTimeoutMs);
      } catch (err) {
        console.warn(`[warn] poll ${poll.messageId}: ${err.message}`); // try again at the next check
      }
    }
  } finally {
    running = false;
  }
}

async function checkOne(client, db, poll, now) {
  const channel = await client.channels.fetch(poll.channelId).catch((err) => {
    if (err.code === UNKNOWN_CHANNEL) return null;
    throw err;
  });
  // force: true asks Discord again. Without it discord.js returns its cached copy of the message (saved when the
  // bot posted the poll), which never learns that the poll has ended. messages.fetch takes ONE argument, so the
  // id and force go together in one object; fetch(id, { force: true }) would silently ignore force.
  const message = channel ? await channel.messages.fetch({ message: poll.messageId, force: true }).catch((err) => {
    if (err.code === UNKNOWN_MESSAGE) return null;
    throw err;
  }) : null;

  if (!message?.poll) {
    // The channel or the poll message was deleted: nothing to announce, stop tracking it.
    db.closePoll(poll.messageId);
    console.warn(`[warn] poll ${poll.messageId} no longer exists; stopped tracking it`);
    return;
  }
  // Logged on purpose: it shows in the terminal what each check sees, which is how stuck polls get diagnosed.
  console.log(`[poll] ${poll.messageId}: finalized=${message.poll.resultsFinalized}`);
  if (!message.poll.resultsFinalized) return; // still running

  // Answer ids are 1, 2, 3... in the order we created them, which is the order of poll.options.
  const answers = poll.options.map((option, i) => ({
    key: option,
    votes: message.poll.answers.get(i + 1)?.voteCount ?? 0,
  }));
  const { winners, topVotes, total } = tallyPoll(answers);

  const late = now - poll.endsAt > LATE_MS;
  const text = formatPollResult({ winners, topVotes, total }) + (late ? '\n(Announced late: the bot was offline when the poll ended.)' : '');
  await channel.send({ content: text, allowedMentions: { parse: [] } });
  db.closePoll(poll.messageId); // only after the message was sent, so a failed send is retried next time
  console.log(`[poll] ${poll.messageId}: result announced`);
}

module.exports = { checkPolls, withTimeout };
