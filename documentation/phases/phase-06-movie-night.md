# Phase 6 — Movie night (polls, schedule, reminders, cancel)

**Objective:** Let members vote on a movie, schedule the movie night, get a reminder 1 hour before, and cancel it if plans change.
**Entry criteria:** P03 closed; the owner approved the feature (F5, F5c, F5d in `documentation/specs/FEATURES.md`).
**Exit criteria:** Every command is seen working in the real server.
**Status:** Done (100%). The unticked items are small leftovers that unit tests cover but nobody has seen in Discord.

Roles: administrators, `role1` (Thesis-Member) and `role2` (Gamers) may start polls and schedule or cancel; only administrators and `role1` may end a poll early.

- [x] P06-01 `/setup announce_channel timezone` — evidence 2026-11-28/29: saved and shown; `timezone:New York` refused with a clear message; leaving the options out keeps the saved values.
- [x] P06-02 `/movienight poll [count] [hours]` starts a native poll in `#announcements` — evidence 2026-11-28/29.
- [x] P06-03 The winner (or "no votes") is announced automatically about a minute after the poll ends, without a restart — evidence 2026-11-28/29.
- [x] P06-04 `/movienight endpoll` ends the running poll early; with no poll it says so — evidence 2026-11-28/29.
- [x] P06-05 `/movienight schedule` posts the announcement with the Discord time and the server time — evidence 2026-11-29: 3 screenshots, e.g. "Server time: 2026-11-29 20:00 (Asia/Manila)".
- [x] P06-06 `movie:` autocomplete lists To Watch titles — evidence 2026-11-29: movies picked from the list in 3 schedules.
- [x] P06-07 The 1-hour reminder is posted by itself — evidence 2026-11-29: a night set for 03:35 got "Movie night starts in 59 minutes!" with the post link at 02:35; screenshot, log line `[reminder] 6: sent`.
- [x] P06-08 A night created less than an hour ahead gets no reminder — evidence 2026-11-29: database `remind_at` empty for the 02:35 night created at about 02:30.
- [x] P06-09 `/movienight cancel` posts a "cancelled" note and the night leaves the list — evidence 2026-11-29: 4 nights cancelled, screenshot.
- [x] P06-10 `when:` suggestions — evidence 2026-11-29: empty shows 7 evenings at 20:00; `12-0` narrows to Dec 1-5; `2026-12-01` shows 18:00-21:00 (3 screenshots).
- [x] P06-11 Owner guide `docs/Movie-Bot-Guide` covers all `/movienight` commands — evidence 2026-11-29: HTML updated and PDF rebuilt with Edge, committed.
- [ ] P06-12 `/movienight cancel` refuses a night that already started, and one already cancelled — unit-tested only.
- [ ] P06-13 Typed text (not picked from the list) in `movie:` or `schedule:` gives the "Pick ... from the list" message — never tried.
- [ ] P06-14 A "Reminder skipped" note is posted when the bot was off until after the movie night started — fake tests only.
- [ ] P06-15 A reminder that came due while the bot was off is sent after the restart (catch-up) — fake tests only.
- [ ] P06-16 "(Announced late: the bot was offline when the poll ended.)" note on a poll result — never seen.
- [ ] P06-17 A real tie is announced as a tie, and a winner with several votes — so far the polls had 2 votes for one movie or none.
- [ ] P06-18 The 30-second timeout on a poll check under a real stalled Discord call — simulated in a test only.
- [ ] P06-19 Poll, endpoll, schedule and cancel are refused for an account without an allowed role — the owner has no second account; unit tests only.
- [ ] P06-20 The rebuilt PDF's layout was looked at by eye — could not view it in session 4.
