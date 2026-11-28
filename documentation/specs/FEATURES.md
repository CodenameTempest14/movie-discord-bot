# Features & Phase Plan (v2: data source, PopCornmeter and permissions approved; features F0-F6 awaiting final OK)

Nothing below is built until the owner approves it. Device at planning: desktop.

## What the server does today (manual)
A forum channel `#movie-recommendations`. Each post is one movie:
- Title: `Movie Name (Year)`
- Tag: `To Watch` / `Watched` / `Coming Soon`
- First message: IMDb rating, Rotten Tomatoes %, PopCornmeter %, description, duration, poster image.
The bot should do all of this automatically.

## Decisions so far
- Purpose: automate the movie forum channel (repo: `movie-discord-bot`).
- Per-server settings (owner, 2026-11-22): each server picks its own forum channel.
- Stack: Node.js, discord.js (scaffolded). Storage: SQLite (P03).
- Hosting: the owner's PC for now.
- Data sources: **TMDB plus OMDb (NEW, needs approval)**. TMDB gives title, year, plot, runtime, poster, release date.
  OMDb is the usual source for the IMDb rating and the Rotten Tomatoes score. Both need free API keys in `.env`
  (`TMDB_API_KEY`, `OMDB_API_KEY`). I will confirm exactly which fields each returns by reading their docs in P02.
- **Known gap:** the PopCornmeter (RT audience score) is, as far as I know, not offered by either API. Options:
  (a) leave it out, (b) let the user type it in as an optional command field, (c) scrape RT (not recommended: against
  their terms and fragile). Owner to choose.

## Owner decisions (2026-11-22)
- PopCornmeter: optional command field, left out of the post if blank.
- OMDb approved alongside TMDB.
- `/addmovie`, `/watched`, `/unwatched` are limited to a role chosen in `/setup` (stored per server).

## Proposed features
| ID | Feature | Commands | Storage |
|----|---------|----------|---------|
| F0 NEW | Setup: pick the forum channel for this server | `/setup channel:<forum>` (admin only) | yes |
| F1 NEW | Add a movie: bot searches, then creates the forum post with title `Name (Year)`, ratings, description, duration, poster and the right tag (`Coming Soon` if the release date is in the future, else `To Watch`) | `/addmovie title:<text> [year]` | yes (link post to movie) |
| F2 NEW | Mark watched / unwatched: swaps the tag on the post | `/watched`, `/unwatched` (run inside the post) | yes |
| F3 | Movie info without posting (quick lookup) | `/movie title:<text>` | no |
| F4 | Recommendations by genre, or similar to a movie | `/recommend`, `/similar` | no |
| F5 | Movie night polls with scheduling and reminders | `/movienight poll`, `schedule` | yes |
| F6 NEW | Refresh: update ratings, and flip `Coming Soon` to `To Watch` after release | `/refresh`, or automatic | yes |

Open points on F1: the poll of several search matches (choose from a dropdown when a title is ambiguous),
duplicate check (do not post the same movie twice), and who may use it (everyone, or a role).

## Added during build (owner requested, 2026-11-22)
- **F7 `/apiusage`** (admins, Manage Server): shows OMDb requests used today against the free tier's 1,000/day.
  OMDb does not report remaining quota (its docs state no such endpoint), so the bot counts its own requests per UTC day;
  OMDb also does not say when its limit resets. If OMDb replies "limit reached", `/refresh` and the daily refresh stop early.
- **Daily refresh (F6) is automatic**, checked hourly, run once per 24 hours; `/refresh` runs it on demand.
- **`/watched` and `/unwatched`** work only inside posts the bot created (not hand-made posts).

## F4 details (P05, owner approved 2026-11-22; exact behaviour drafted by Claude, owner may adjust)
- **`/recommend genre:<choice> [genre2:<choice>] [min_rating:<1-10>]`**: TMDB `discover/movie` with `with_genres`
  (two genres = both required), `vote_average.gte` (default 6.5), `vote_count.gte` 300 (filters out obscure titles),
  `sort_by=popularity.desc`, no adult titles. Picks 5 at random from the first page (20 results) so repeat runs vary.
  Genres are a fixed dropdown (TMDB's genre ids), so there is no free-text input to validate.
- **`/similar title:<text> [year]`**: finds the movie like `/movie` does, then asks TMDB `/movie/{id}/recommendations`;
  if that is empty it falls back to `/movie/{id}/similar`. Shows the top 5, excluding the movie itself.
- **Output (both):** one embed, one line per movie: `Title (Year) ⭐ 7.8 : short description` (description cut to
  150 chars), the TMDB notice in the footer. TMDB's rating is shown (no OMDb calls, so no OMDb quota is used).
- Open to everyone; replies are public like `/movie`. No storage. Not-found and API errors give a plain message.

## F5 details (P06): PROPOSED, awaiting owner approval
Owner answers (2026-11-22): poll choices come from the To Watch posts, picked randomly; poll and schedule are limited to
Thesis-Member and Gamers (plus administrators; changed from Officer in session 3), the same roles as `/addmovie`; announcements and reminders go to a
separate text channel.
- **`/setup` gets one new optional option**, `announce_channel:<text channel>`, stored per server. Movie night commands
  refuse politely until it is set. The bot needs View Channel, Send Messages and Embed Links there.
- **`/movienight poll [count:2-5, default 4] [hours:1-168, default 24]`**: picks `count` random posts that carry the
  `To Watch` tag (not `Coming Soon`, not `Watched`) and starts a native Discord poll in the announcement channel.
  Fewer To Watch posts than `count` means it uses what exists (needs at least 2, otherwise it says so).
  When the poll ends the bot announces the winner with a link to its post. A tie is announced as a tie, with a random
  pick among the tied movies offered by a second message only if the owner wants that (open point 2).
  Poll state (message id, end time, post ids) is stored in SQLite so a restart does not lose a poll.
- **`/movienight schedule movie:<winner or post link> when:<YYYY-MM-DD HH:MM>`**: records the movie night and posts it in
  the announcement channel, then posts a reminder **1 hour before** (stored in SQLite, so it survives restarts).
  Whether it also creates a Discord Scheduled Event is open point 3.
- **Not included:** voting on movies that are not in the forum, recurring movie nights, per-user reminders.
- **Validation:** `count` and `hours` have min/max in the command; `when` is parsed strictly and must be in the future;
  the movie must be a post the bot created.
- **Tests first** for: choosing random To Watch posts (fixed random function), tally and tie rules, parsing `when`,
  reminder due-time check. Discord behaviour is verified by hand, with the bot running.
- **Owner decisions (2026-11-22):** (1) timezone is one per server, set in `/setup` (an IANA name such as `America/New_York`,
  validated by the bot); (2) a tie is announced as a tie, no random pick; (3) announcement and reminder only, no Discord
  Scheduled Event (so no Manage Events permission); (4) poll default length 24 hours (`hours` option 1-168).
- **PC hosting:** if the bot is off when a poll ends or a reminder is due, it catches up on the next start (late
  announcement, and a reminder is skipped with a note if the movie night has already started).
- **Status (end of session 3): owner approved building. Step 1 `/setup` options `announce_channel` + `timezone`: BUILT AND VERIFIED.
  Step 2 `/movienight poll` with the automatic winner announcement: BUILT AND VERIFIED. F5c `/movienight endpoll` (below): BUILT AND
  VERIFIED. Step 3 `/movienight schedule`: BUILT, the announcement VERIFIED in Discord (session 4, 2026-11-29); the 1-hour reminder
  was BUILT AND VERIFIED in Discord (2026-11-29: a night at 03:35 got its reminder at 02:35, "starts in 59 minutes"). P06 is complete.
  Extra commands: see F5d.** Added in step 2 without being in the original text:
  only one running poll per server; the bot needs the Create Polls permission in the announcement channel.

## F5b (P06 add-on): announce each vote as it is cast. CANCELLED by the owner (2026-11-28). Do not build.
Owner first picked "option 2" (bot announces each vote), then cancelled it the same day: Discord's own live counts are enough.
Kept only as a record. The details below were a proposal and nothing was built.
- **Behavior:** whenever someone votes in a movie night poll the bot started, it posts a short message in the same channel as
  a reply to the poll, e.g. `🗳️ @Name voted for **The Odyssey (2026)**`. The name is a mention that does not ping.
- **Removing a vote:** `@Name removed their vote for ...` (open point 1: or stay silent).
- **Changing a vote** is a remove plus an add, so it shows as two messages.
- **Only polls the bot started** (the ones in the `polls` table, still open) are announced; other polls are ignored.
- **Technical:** needs the `GuildMessagePolls` gateway intent (not privileged, no portal change) and discord.js `messagePollVoteAdd` /
  `messagePollVoteRemove` events. Voter IDs are shown in Discord only and are never written to logs or the database.
- **Limits:** votes cast while the bot is off are not announced (the final count is still right at the end). In a busy poll this
  can be many messages (open point 2: option to turn it off per poll, e.g. `/movienight poll announce_votes:false`).
- **Tests first** for the message text (single vote, removal, long movie names). Discord behaviour is checked by hand.
- **Open points for the owner:** (1) announce removed votes, or only new votes? (2) per-poll off switch, or always on?
- **Order:** build only after the `/movienight poll` result announcement is verified (one unverified change at a time).

## F5c (P06 add-on): end a poll early. BUILT AND VERIFIED in Discord (session 3). APPROVED by the owner (2026-11-28/29): admins plus the `role1` role from `/setup`
Requested by the owner 2026-11-28 (after step 2 was verified in Discord). **Final decision: server administrators and members
with the role saved as `role1` in `/setup` (Thesis-Member today) may end a poll; the Gamers role (role2) may not.** The text
below is the original proposal; where it says "admins only", this decision replaces it.
- **`/movienight endpoll`**: ends the server's running movie night poll right away. Discord then counts it as finished and the
  bot announces the winner (or tie) exactly as for a poll that ran out of time. Discord only lets a poll's author end it, and the
  author is the bot, so this command is the only way to end one early.
- **Who:** server administrators only (the Administrator permission, like the owner). NOT the Thesis-Member / Gamers roles
  (open point 1: or also those roles?).
- **No running poll:** replies that there is none. Reply to the admin is private (ephemeral); the winner message is public.
- **Technical:** discord.js `poll.end()` on the stored poll message, then one immediate `checkPolls` so the result is announced
  within seconds instead of waiting up to a minute. No new tables, no new intents.
- **Tests first** for the admin-only rule (new pure function) and for "no open poll". Discord behaviour is checked by hand.
- **Open point for the owner:** (1) admins only, or admins plus the allowed roles?
- **Order:** nothing else is unverified now, so this can be built as soon as the owner approves.

## F5d (P06 add-ons): `/movienight cancel` and `when:` suggestions. APPROVED by the owner (2026-11-29), BUILT AND VERIFIED in Discord (session 4)
Requested after step 3 (`/movienight schedule`) was built. Owner chose "cancel + when autocomplete". Exact behaviour below was
drafted by Claude; the owner may adjust it.
- **`/movienight cancel schedule:<pick from list>`**: cancels an upcoming movie night. The `schedule:` option autocompletes the
  server's upcoming (not started, not cancelled) movie nights, shown as `Title: YYYY-MM-DD HH:MM` in the server timezone.
  Cancelling stops the reminder and posts a short "cancelled" note (with the post link) in the announcement channel.
- **Who:** same as `/movienight schedule` (administrators, role1 and role2).
- **Refused with a clear message:** a schedule that already started, was already cancelled, or belongs to another server;
  typed text that was not picked from the list.
- **Technical:** new `cancelled` column in `schedules` (added to existing databases by the same upgrade step used before);
  `listDueReminders` skips cancelled rows; a new `cancelSchedule(id)` returns true only for the call that cancelled it.
  The cancel announcement is sent before the row is marked, so a failed send leaves it uncancelled.
- **`when:` suggestions:** while typing `when:`, the bot suggests the next 7 evenings at 20:00 in the server timezone (today
  only if 20:00 is still in the future). If a full date `YYYY-MM-DD` is typed, it suggests that date at 18:00, 19:00, 20:00
  and 21:00. Suggestions are only help: whatever is sent is still parsed strictly by `parseWhen`.
- **Not included:** editing or moving a schedule (cancel and schedule again), a Discord Scheduled Event.
- **Tests first** for: building the `when` suggestion list (timezone and daylight saving aware), "can this schedule be
  cancelled" rule, `cancelled` rows skipped by `listDueReminders`, the cancel DB method. Discord behaviour is checked by hand.
- **Order:** build only after `/movienight schedule` is verified in Discord (one unverified change at a time). The owner chose to
  go on after the announcement was verified; the reminder was verified later the same day.
- **Evidence (2026-11-29):** `/movienight cancel` posted the "cancelled" note for 4 movie nights (screenshots) and they left the list;
  `when:` suggestions: empty field showed 7 evenings at 20:00, `12-0` narrowed to Dec 1-5, `2026-12-01` showed 18:00-21:00.
  Not seen: cancel refused for a started or already cancelled night, and refusal for a non-allowed account.

## P07 hosting: DECIDED (owner, 2026-11-22): stay on the owner's PC for now. Revisit later.
Ranking researched 2026-11-22 (third-party sources, they disagree; check the provider's own pages before signing up):
1 Oracle Cloud Always Free, 2 small paid VPS, 3 owner's PC, 4 small free bot hosts (renewals, low RAM), 5 Replit/Render free tiers
(no persistent storage or always-on), 6 Fly.io (no free tier for new accounts). If hosting is revisited: try Oracle first, cheap VPS as the fallback.
Consequence for P06: reminders and poll results only fire while the PC is on and the bot is running; the bot must handle
being off at the due time (announce late, not lose it).

Options considered (prices not checked):
The bot is a long-running process (a Discord connection plus a local SQLite file and timers for refresh, poll results and
reminders). So it needs always-on hosting with a **persistent disk**; serverless and sleeping free tiers do not fit.
| Option | Upside | Downside |
|--------|--------|----------|
| Stay on the owner's PC | Free, nothing to change | Bot is offline when the PC is off or asleep; reminders and poll results are missed |
| Small VPS (a few USD/month) | Always on, full control, SQLite file just works | Monthly cost, owner must manage the server (updates, restarts) |
| Free-tier cloud VM | Free | Signup rules and limits change; may reclaim idle instances |
| App platform (Railway, Fly.io, etc.) | Easy deploys from GitHub | Needs a paid persistent volume for SQLite; cost varies |
Whatever is chosen: secrets go in the host's environment settings (never in git), the bot restarts itself on a crash or reboot,
and the SQLite file is backed up. The `.env` keys (`DISCORD_TOKEN`, `CLIENT_ID`, `GUILD_ID`, `TMDB_API_KEY`, `OMDB_API_KEY`) are moved by the owner.

## Phases
| Phase | Goal | Done when |
|-------|------|-----------|
| P01 Foundation | Bot created, `.env` filled, 3 existing commands verified, README | Commands answer in Discord |
| P02 Movie data | TMDB + OMDb client, `/movie`, error and not-found handling, tests on parsing | `/movie` verified in Discord |
| P03 Forum automation | SQLite, `/setup`, `/addmovie` (F0, F1), tag logic | A post identical in layout to the manual ones is created |
| P04 Watched + refresh | `/watched`, `/unwatched`, `/refresh` (F2, F6) | Tag swaps and persists after restart |
| P05 Recommendations | F4 | Verified in Discord |
| P06 Movie night | F5 | Poll runs end to end |
| P07 Hosting | Only if always-on is wanted | Bot online without the PC |

## Rules applied in every phase
- Test-first for logic with a correct answer (response parsing, year/tag rules, duration formatting).
- Verify in real Discord, not just tests. One unverified change at a time.
- Validate all command options. Never log Discord IDs, usernames or message content.
- Bot needs forum permissions (create posts, manage tags/threads). Confirmed in P03 against Discord's docs.
- Respect TMDB/OMDb rate limits and attribution terms (read their pages in P02).
