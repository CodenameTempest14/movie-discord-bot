# Current State (updated 2026-11-29, end of session 3, DESKTOP)

## Phase progress
| Phase | Status | % |
|---|---|---|
| P00 Planning | Done | 100% |
| P01 Foundation | Done | 100% |
| P02 Movie data (/movie, TMDB + OMDb) | Done | 100% |
| P03 Forum automation (/setup, /addmovie, SQLite) | Done | 100% |
| P04 Watched + refresh (/watched, /unwatched, /refresh, daily refresh, /apiusage) | Done | 100% |
| P05 Recommendations (/recommend, /similar) | Done, verified in Discord | 100% |
| P06 Movie night (polls, schedule, reminders) | In progress: steps 1 and 2 and the `endpoll` add-on built AND verified in Discord; step 3 (schedule + reminder) not started | 70% |
| P07 Hosting | Decided: stay on the owner's PC for now; Oracle Cloud Always Free is the first thing to try later | 20% (decision and research only) |

## Where things are
- Repo: https://github.com/CodenameTempest14/movie-discord-bot (branch `main`). Session 3 work is committed locally; push only with the owner's approval (see the end of the session 3 log).
- The bot runs from the owner's PC: `npm start` (needs the PC awake and the terminal open). Commands are registered per guild with `npm run deploy`. **Restart the bot after every code change**, otherwise it runs the old code.
- The bot is in ONE server, "Software Dev`", which holds the real forum `#movie-recommendations`, and an `#announcements` channel for movie night.
- Tests: `npm test` (107 passing). Secrets live only in `.env` (gitignored): DISCORD_TOKEN, CLIENT_ID, GUILD_ID, TMDB_API_KEY, OMDB_API_KEY.
- Owner-facing guide: `docs/Movie-Bot-Guide.pdf` (source `docs/Movie-Bot-Guide.html`). Does NOT cover `/setup` movie night options, `/movienight poll` or `/movienight endpoll` yet; update it when P06 is finished.
- Icon and banner: source SVGs in `assets/`; PNGs were uploaded by the owner in the Developer Portal.
- Saved server settings (set with `/setup`): forum `#movie-recommendations`, announcements `#announcements`, timezone `Asia/Manila`, allowed roles **Thesis-Member (role1) and Gamers (role2)**, plus administrators. The owner changed role2 from Officer to Gamers in session 3 (Gamers are the most active members).

## Verified in Discord (session 3, 2026-11-28/29)
- P06 step 1: `/setup` with `announce_channel` and `timezone`: saved and shown; `timezone:New York` refused with a clear message; leaving the options out keeps the saved values.
- P06 step 2: `/movienight poll [count 2-5, default 4] [hours 1-168, default 24]` starts a native poll in `#announcements` with random To Watch posts. The winner (or a "no votes" message) is announced by the bot automatically, about a minute after the poll ends, without a restart.
- F5c `/movienight endpoll`: ends the running poll early; with no running poll it says so. Allowed: administrators and the `role1` role.

## Not verified (honest list)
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

## P06 step 3 (next): `/movienight schedule movie:<winner or post> when:<YYYY-MM-DD HH:MM in the server timezone>`
Approved plan (full text in FEATURES.md "F5 details"):
- Posts an announcement in `#announcements`, and a reminder **1 hour before** (stored in SQLite so it survives restarts; catch-up after downtime: a late reminder is skipped with a note if the movie night has already started).
- No Discord Scheduled Event. Roles allowed: Thesis-Member, Gamers, administrators (same as `/addmovie` and `/movienight poll`).
- `when` is parsed strictly in the server timezone (`Asia/Manila` is saved) and must be in the future; the movie must be a post the bot created.
- Tests first: parsing `when` with timezones (including daylight saving for non-Manila zones), "is the reminder due" check, and the late/skip rule. Use a new `schedules` (or similar) table in `src/db.js`.
- Open for the owner to confirm at the start of step 3: whether `movie:` is a post link, a title picked from To Watch posts, or the winner of the last poll (the plan says "winner/post").

## Known notes / risks
- Windows Controlled Folder Access blocks new programs in `D:\Documents` (PowerShell cannot write there, and shell redirects like `cat >>` fail; `node` and the editor tools can).
- Network to Discord is sometimes slow on new connections; keep-alive agent in `src/index.js` mitigates it.
- A bot started BEFORE a command file existed does not know the command ("The application did not respond"): restart the bot after code changes. Never run it on two PCs at once.
- `data/bot.sqlite` is gitignored: a second PC (laptop) has its own empty movie list, so use one PC as the bot's home.
- OMDb reports no remaining quota; `/apiusage` counts the bot's own requests per UTC day.
- TMDB terms: show the TMDB notice, no commercial use, do not cache TMDB data over 6 months (only IDs are stored).
- PopCornmeter is typed by hand (optional `popcornmeter:` option); no API provides it.

## Session log
- Session 3 (2026-11-28/29, desktop, Sonnet 5.5): verified P06 step 1; built and verified `/movienight poll` and the winner announcement; fixed two bugs (stale cached poll message, `end()` after expiry); added and verified `/movienight endpoll` (owner added it; roles decision: admins + role1); owner proposed then cancelled "announce each vote" (F5b, cancelled, nothing built); owner changed role2 from Officer to Gamers.
- Session 2 (2026-11-22, desktop): P05 recommendations verified; P06 designed and step 1 built; hosting decision.

## Open decisions
Hosting later (Oracle Cloud Always Free first, small paid VPS as fallback), whether to rebuild links by scanning the forum, dropdown to choose between ambiguous search results, what `movie:` means in `/movienight schedule`.
