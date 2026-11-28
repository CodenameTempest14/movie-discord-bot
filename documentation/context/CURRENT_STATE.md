# Current State (updated 2026-11-29, end of session 4, DESKTOP)

## Phase progress
| Phase | Status | % |
|---|---|---|
| P00 Planning | Done | 100% |
| P01 Foundation | Done | 100% |
| P02 Movie data (/movie, TMDB + OMDb) | Done | 100% |
| P03 Forum automation (/setup, /addmovie, SQLite) | Done | 100% |
| P04 Watched + refresh (/watched, /unwatched, /refresh, daily refresh, /apiusage) | Done | 100% |
| P05 Recommendations (/recommend, /similar) | Done, verified in Discord | 100% |
| P06 Movie night (polls, schedule, reminders) | Done: poll, endpoll, schedule, the 1-hour reminder, cancel and `when:` suggestions are all verified in Discord | 100% |
| P07 Hosting | Decided: stay on the owner's PC for now; Oracle Cloud Always Free is the first thing to try later | 20% (decision and research only) |

## Where things are
- Documentation layout (changed 2026-11-29 to match the Init project): `documentation/` holds `context/` (this file and `NEXT_SESSION_PROMPT.md`), `specs/FEATURES.md`, `phases/`, `phase-reports/`, `DECISIONS.md` and `PROGRESS_LOG.md`. `CLAUDE.md` and `README.md` stay in the project root, the owner's guide in `docs/`. `CLAUDE.md` now has a "Features already built" list and hard rule 4 (ask the owner at every session start whether they want to modify any feature).
- Checklists: `documentation/phases/phase-NN-name.md`, one per phase, in the same layout as the Init heat-monitoring project (added 2026-11-29, session 4). Unticked items are exactly what has not been seen working in Discord yet. Tick items in the same commit as the work, with evidence.
- Repo: https://github.com/CodenameTempest14/movie-discord-bot (branch `main`). Sessions 3 and 4 are pushed (last commit `e310609`, pushed 2026-11-29 with the owner's approval). Push again only with approval.
- The bot runs from the owner's PC: `npm start` (needs the PC awake and the terminal open). Commands are registered per guild with `npm run deploy`. **Restart the bot after every code change**, otherwise it runs the old code.
- The bot is in ONE server, "Software Dev`", which holds the real forum `#movie-recommendations`, and an `#announcements` channel for movie night.
- Tests: `npm test` (139 passing). Secrets live only in `.env` (gitignored): DISCORD_TOKEN, CLIENT_ID, GUILD_ID, TMDB_API_KEY, OMDB_API_KEY.
- Owner-facing guide: `docs/Movie-Bot-Guide.pdf` (source `docs/Movie-Bot-Guide.html`). Updated in session 4 with all `/movienight` commands, the role name Gamers, and new troubleshooting rows. The PDF was rebuilt with Edge (rendered into the scratchpad, then copied, because Controlled Folder Access can block Edge writing in `D:\Documents`). I could not view the PDF pages in session 4 (no page viewer), so its layout has not been checked by eye.
- The bot was left RUNNING in the background by Claude at the end of session 4 (started from Claude's session, not the owner's terminal). Do not start a second copy; stop it (Task Manager, node.exe) before running `npm start` yourself.
- Icon and banner: source SVGs in `assets/`; PNGs were uploaded by the owner in the Developer Portal.
- Saved server settings (set with `/setup`): forum `#movie-recommendations`, announcements `#announcements`, timezone `Asia/Manila`, allowed roles **Thesis-Member (role1) and Gamers (role2)**, plus administrators. The owner changed role2 from Officer to Gamers in session 3 (Gamers are the most active members).

## Verified in Discord (session 3, 2026-11-28/29)
- P06 step 1: `/setup` with `announce_channel` and `timezone`: saved and shown; `timezone:New York` refused with a clear message; leaving the options out keeps the saved values.
- P06 step 2: `/movienight poll [count 2-5, default 4] [hours 1-168, default 24]` starts a native poll in `#announcements` with random To Watch posts. The winner (or a "no votes" message) is announced by the bot automatically, about a minute after the poll ends, without a restart.
- F5c `/movienight endpoll`: ends the running poll early; with no running poll it says so. Allowed: administrators and the `role1` role.

## Verified in Discord (session 4, 2026-11-29)
- `/movienight schedule movie:<autocomplete> when:<...>`: posts the announcement in `#announcements` with the Discord timestamp (shown in the reader's own timezone) and the server time, e.g. `2026-11-29 20:00 (Asia/Manila)`. Seen for 3 movies.
- `/movienight cancel schedule:<autocomplete>`: posts the "cancelled" note; cancelled nights leave the list. Seen for 4 nights.
- **The 1-hour reminder:** a night scheduled for 03:35 got its reminder at 02:35 by itself ("Movie night starts in 59 minutes! Tonight's movie: ..." with the post link; log line `[reminder] 6: sent`). Owner confirmed with a screenshot.
- A night scheduled less than an hour away (02:35 created at ~02:30) correctly got NO reminder (database `remind_at` empty).
- `when:` suggestions: empty shows 7 evenings at 20:00 (today first); `12-0` narrows to Dec 1-5; `2026-12-01` shows 18:00-21:00 on that date.

## Not verified (honest list)
- The "Reminder skipped" note and the reminder catch-up after the bot was off (fake tests only).
- `/movienight cancel` refusals (already started, already cancelled) and the refusal for a non-allowed account.
- The wording of `schedule`'s reply when no reminder is possible (the behaviour itself was seen, see above).
- Typed text (not picked from the list) in `movie:` or `schedule:`: refusal message.
- `/movienight endpoll` and `/movienight poll` from an account that is NOT allowed (the refusal message). The owner has no second account; only unit tests cover the rule (`canEndPoll`, `canManageMovies`).
- The 30-second timeout on a poll check (so a stalled Discord call cannot block later checks): simulated in a test only, never seen happening for real.
- The "(Announced late: the bot was offline when the poll ended.)" note (used when a result is announced more than 10 minutes late): never seen.
- Tie announcement and a real winner with several votes: the real polls so far had 2 votes for one movie or no votes. Covered by unit tests only.
- Carried over from session 2: that two runs of the same `/recommend` give different picks; that unreleased movies spend zero OMDb requests.

## Lessons from session 3 (read before touching poll code)
- discord.js `channel.messages.fetch()` takes ONE argument. `fetch(id, { force: true })` silently ignores `force` and returns the cached message (which never learns a poll ended). Use `fetch({ message: id, force: true })`. This bug cost most of the session; it showed as "polls are only announced after a restart".
- `Poll.end()` throws `PollAlreadyExpired` once the poll's end time has passed, even if Discord is still counting. `pollNeedsEnding` in `src/movienight-logic.js` guards this.
- The `polls` table keeps the ORIGINAL `ends_at`; an early `endpoll` does not change it. Only the `open` flag (1 until the result is announced) matters for the checker.
- The checker (`src/movienight-poll.js`) runs 10 s after start and then every minute. It prints `[poll] <id>: finalized=...` and `result announced` lines on purpose; these are how stuck polls are diagnosed. Each poll check has a 30 s timeout.
- Only one poll can run per server at a time (added by me in step 2; the owner did not object).
- The bot needs the **Create Polls** permission in `#announcements` (the command reports it if missing).
- When a bot test fake mimics discord.js, copy the REAL signature from `node_modules/discord.js/src`, not from memory.

## How step 3 and its add-ons work (built in session 4; plan in documentation/specs/FEATURES.md "F5 details" and "F5d")
- Owner decided `movie:` is a **title picked from an autocomplete list of To Watch posts** (the value sent is the forum thread id). Typed text is refused.
- Schedules live in the `schedules` table (`src/db.js`): `starts_at`, `remind_at` (= start minus 1 hour, NULL when the night is under an hour away), `reminded`, `cancelled`. The `cancelled` column is added to older databases automatically.
- `src/movienight-logic.js`: `parseWhen` (strict `YYYY-MM-DD HH:MM` in the server timezone, DST gap refused, fall-back uses the first occurrence, must be in the future), `reminderAction` (wait / send / skip), `suggestWhen`, `cancelCheck`, text formatters.
- `src/movienight-reminder.js`: `checkReminders` runs 12 s after start and every minute. A reminder is marked done only after it was sent. Late but before the start: sent. After the start: a "Reminder skipped" note is posted. A deleted announcement channel drops the reminder.
- `index.js` now also answers `isAutocomplete()` interactions by calling the command's `autocomplete` (must answer within 3 seconds; the `movie:` list gives up after 2.5 s and shows nothing).
- Several movie nights can be scheduled at the same time (no limit was asked for). `permission checks` in `scheduleNight` and `cancelNight` are copied from `startPoll` rather than shared (startPoll was left untouched on purpose).

## Known notes / risks
- Windows Controlled Folder Access blocks new programs in `D:\Documents` (PowerShell cannot write there, and shell redirects like `cat >>` fail; `node` and the editor tools can).
- Network to Discord is sometimes slow on new connections; keep-alive agent in `src/index.js` mitigates it.
- A bot started BEFORE a command file existed does not know the command ("The application did not respond"): restart the bot after code changes. Never run it on two PCs at once.
- `data/bot.sqlite` is gitignored: a second PC (laptop) has its own empty movie list, so use one PC as the bot's home.
- OMDb reports no remaining quota; `/apiusage` counts the bot's own requests per UTC day.
- TMDB terms: show the TMDB notice, no commercial use, do not cache TMDB data over 6 months (only IDs are stored).
- PopCornmeter is typed by hand (optional `popcornmeter:` option); no API provides it.

## Session log
- Session 4 (2026-11-29, desktop, Sonnet 5.5): built `/movienight schedule` (+ reminder checker), `/movienight cancel` and `when:` suggestions, all test-first (107 -> 139 tests); verified schedule announcement, cancel and suggestions in Discord; the reminder was verified later the same day (a 03:35 night got its reminder at 02:35); updated the guide (HTML + PDF), FEATURES, READMEs. Owner approved F5d (cancel + when suggestions) during the session. Added autocomplete handling to `index.js`.
- Session 3 (2026-11-28/29, desktop, Sonnet 5.5): verified P06 step 1; built and verified `/movienight poll` and the winner announcement; fixed two bugs (stale cached poll message, `end()` after expiry); added and verified `/movienight endpoll` (owner added it; roles decision: admins + role1); owner proposed then cancelled "announce each vote" (F5b, cancelled, nothing built); owner changed role2 from Officer to Gamers.
- Session 2 (2026-11-22, desktop): P05 recommendations verified; P06 designed and step 1 built; hosting decision.

## Open decisions
Hosting later (Oracle Cloud Always Free first, small paid VPS as fallback), whether to rebuild links by scanning the forum, dropdown to choose between ambiguous search results. Settled in session 4: `movie:` is a To Watch title picked from a list. Not asked yet: whether to allow only one scheduled movie night at a time, editing a schedule (today: cancel and schedule again), what the next phase after P06 is.
