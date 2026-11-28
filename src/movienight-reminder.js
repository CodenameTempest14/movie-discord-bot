// Sends the "movie night starts in an hour" reminders. Runs every minute and once at start, so a reminder that came
// due while the bot was off is caught up (sent late, or skipped with a note if the movie night already started).
const { reminderAction, formatReminder, formatSkippedReminder } = require('./movienight-logic');
const { withTimeout } = require('./movienight-poll');

const UNKNOWN_CHANNEL = 10003;
const STEP_TIMEOUT_MS = 30_000; // one reminder (a couple of Discord calls) must finish within this

let running = false;

// Checks every due reminder once. Safe to call often.
async function checkReminders(client, db, now = Date.now(), { stepTimeoutMs = STEP_TIMEOUT_MS } = {}) {
  if (running) return;
  running = true;
  try {
    for (const schedule of db.listDueReminders(now)) {
      try {
        await withTimeout(remindOne(client, db, schedule, now), stepTimeoutMs);
      } catch (err) {
        console.warn(`[warn] reminder ${schedule.id}: ${err.message}`); // not marked done, so the next check retries
      }
    }
  } finally {
    running = false;
  }
}

async function remindOne(client, db, schedule, now) {
  const action = reminderAction(schedule, now);
  if (action === 'wait') return;

  const channel = await client.channels.fetch(schedule.channelId).catch((err) => {
    if (err.code === UNKNOWN_CHANNEL) return null;
    throw err;
  });
  if (!channel) {
    db.markReminded(schedule.id); // the channel is gone: nothing to send to, stop trying
    console.warn(`[warn] reminder ${schedule.id}: announcement channel no longer exists; dropped it`);
    return;
  }

  const movie = { threadId: schedule.threadId, name: schedule.name };
  const content = action === 'send' ? formatReminder({ movie, startsAt: schedule.startsAt }) : formatSkippedReminder({ movie });
  await channel.send({ content, allowedMentions: { parse: [] } });
  db.markReminded(schedule.id); // only after the message was sent, so a failed send is retried next time
  console.log(`[reminder] ${schedule.id}: ${action === 'send' ? 'sent' : 'skipped (movie night already started)'}`);
}

module.exports = { checkReminders };
