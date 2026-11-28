# Decisions

One line per decision, with who decided and when. Newest at the bottom. Decisions before session 4 were collected from `documentation/specs/FEATURES.md` and `documentation/context/CURRENT_STATE.md`; where a date was not recorded there, only the session is given.

| ID | Decision | Decided by / date | Why / notes |
|---|---|---|---|
| D-001 | Poll choices come from the To Watch posts, picked randomly; poll and schedule limited to the allowed roles plus administrators (same as `/addmovie`) | Owner, 2026-11-22 | Keeps movie night inside the forum list. |
| D-002 | Announcements, polls and reminders go to a separate text channel, set with `/setup announce_channel` | Owner, 2026-11-22 | Keeps the forum clean. |
| D-003 | One timezone per server, set in `/setup` (IANA name, validated); saved value `Asia/Manila` | Owner, 2026-11-22 | `when:` is read in that timezone. |
| D-004 | A poll tie is announced as a tie, with no random pick | Owner, 2026-11-22 | |
| D-005 | No Discord Scheduled Event; announcement and reminder only | Owner, 2026-11-22 | Avoids the Manage Events permission. |
| D-006 | Poll default length 24 hours (`hours` 1-168) | Owner, 2026-11-22 | |
| D-007 | Hosting: stay on the owner's PC for now; Oracle Cloud Always Free is the first thing to try later | Owner, 2026-11-22 | Ranking researched in `documentation/specs/FEATURES.md`. |
| D-008 | Only one running poll per server | Claude in session 3; the owner did not object | Keeps the channel and the results clear. |
| D-009 | `/movienight endpoll` allowed for administrators and `role1` (not `role2`) | Owner, 2026-11-28/29 | Only the bot can end a Discord poll, so the command is the only way. |
| D-010 | "Announce each vote" (F5b) cancelled, nothing built | Owner, 2026-11-28 | Discord's own live counts are enough. |
| D-011 | `role2` changed from Officer to Gamers | Owner, session 3 | Gamers are the most active members. |
| D-012 | `/movienight schedule`: `movie:` is a To Watch title picked from an autocomplete list (not a post link, not the last poll's winner) | Owner, 2026-11-29 | Easiest and safest: only bot-made posts can be picked. |
| D-013 | Add `/movienight cancel` and `when:` suggestions (F5d) | Owner, 2026-11-29 | A wrong date had no fix; typing the exact format by hand is error-prone. |
| D-014 | A night scheduled less than an hour ahead gets no separate reminder; a reminder missed during downtime is sent if the night has not started, otherwise a "Reminder skipped" note | Claude's call in session 4, shown to the owner | Owner did not object. |
| D-015 | Documentation follows the Init project layout (`documentation/` with context, specs, phases, phase-reports, DECISIONS, PROGRESS_LOG) | Owner, 2026-11-29 | Same working habits in both projects. |
| D-016 | At every session start, list the features already built (from CLAUDE.md) and ask whether the owner wants to modify any | Owner, 2026-11-29 | So changes to existing features are deliberate, not forgotten. |
| D-017 | Claude must tell the owner which Claude Code command to use (`/clear`, `/compact`, `/model`, `Esc`, `/resume`) when problems or long chats are likely, and always explain why (hard rule 5) | Owner, 2026-11-29 | The owner is learning and does not want to guess when to clear or compact. |
