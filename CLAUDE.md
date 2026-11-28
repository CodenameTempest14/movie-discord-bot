# CLAUDE.md — Discord Bot

A Discord bot (Node.js, CommonJS). Entry point `src/index.js`; slash commands live in `src/commands/`
(see "Features already built"), loaded by `src/load-commands.js` and registered with `src/deploy-commands.js`.
Run with `npm start`; register commands with `npm run deploy`.
The owner is learning: explain before/while implementing.
Rules below are adapted from the Init heat-monitoring project (`D:\init-heat-monitoring-repo\CLAUDE.md`).

## ⛔ HARD RULES (owner): never skip these
1. **Session start AND end: show the Phase Progress table** with percentages, in the Start and Close Reports.
   Keep the table by hand.
2. **Session end: leave a continuation prompt** the owner can copy and paste into the next session, and
   **show it in the final message**. No prompt, no finished session.
3. **Device check and pull reminder.** **Always ask the owner which device they are working on right now:
   laptop or desktop.** Record it in the Start Report and in the continuation prompt, so the next session knows which
   device the previous one used. If the previous session was on the other device, **remind the owner to pull from
   `main` first** (`git pull origin main`) before any change. Pulling is the owner's to approve; ask first.
4. **Features reminder.** In the first reply of every session, **list the features already built** (the section
   "Features already built" below) and **ask the owner whether they want to modify any of them** before taking on a new task.
   Changing an existing feature is a proposal like a new one: write it into `documentation/specs/FEATURES.md`, wait for approval,
   then build it test-first. Keep the list below current in the same commit that adds, changes or removes a feature.
5. **Tell the owner which Claude Code command to use, and ALWAYS explain why.** When I think the owner may hit a problem, or the
   chat is getting long or slow, say so plainly and name the command, with the reason in plain words. Examples:
   - `/clear` when a task or session is finished (the state is saved in the docs and the continuation prompt, so a fresh chat loses nothing and is faster and cheaper), or when the chat has drifted onto unrelated work.
   - `/compact` when the chat is long but the task is not finished (it summarizes the history to free space, so replies stay fast and nothing mid-task is lost).
   - `/model` when the task needs a different model than the one in use (say which one and why: cost, speed or care needed).
   - `Esc` when I am going the wrong way and the owner wants to stop me and redirect.
   - `/resume` to go back to an earlier chat.
   Say it at the moment it matters (for example, in the Close Report at session end), not only when asked. Never just name a command without the reason.

## Features already built (keep current)
Everything below is verified in Discord unless noted; details and evidence are in `documentation/phases/`.
- **Basics:** `/ping`, `/hello`, `/roll` (dice, 2-1000 sides).
- **Movie info (P02):** `/movie title [year] [popcornmeter]`: details, ratings, poster; no forum post.
- **Forum automation (P03):** `/setup forum role1 [role2] [announce_channel] [timezone]` (admin: forum, allowed roles, announcement channel, server timezone); `/addmovie title [year] [popcornmeter]` creates the forum post with the tag (To Watch, or Coming Soon if unreleased); the same movie is never posted twice.
- **Watched and refresh (P04):** `/watched`, `/unwatched` (inside a bot-made post), `/refresh` plus an automatic daily refresh of ratings and Coming Soon tags, `/apiusage` (OMDb requests used today).
- **Recommendations (P05):** `/recommend genre [genre2] [min_rating]`, `/similar title [year]`.
- **Movie night (P06):** `/movienight poll [count] [hours]` (native poll of random To Watch movies, winner or tie announced automatically), `/movienight endpoll` (admins and role1), `/movienight schedule movie when` (announcement now, reminder 1 hour before, `when:` suggestions), `/movienight cancel schedule`.
- **Who may use what:** administrators and the `/setup` roles (Thesis-Member = role1, Gamers = role2) for `/addmovie`, `/watched`, `/unwatched`, `/refresh` and the movie night commands, except ending a poll early (admins and role1 only). `/movie`, `/recommend`, `/similar` are for everyone.
- **Not built:** hosting off the owner's PC (P07), Discord Scheduled Events, editing a schedule (cancel and schedule again), announcing each vote (cancelled).

## Where the docs are
`documentation/` (like the Init project): `context/CURRENT_STATE.md` (read first), `context/NEXT_SESSION_PROMPT.md`, `specs/FEATURES.md`, `phases/` (checklists), `phase-reports/`, `DECISIONS.md`, `PROGRESS_LOG.md`. The owner's guide is `docs/Movie-Bot-Guide.pdf`.

## Every session
- **Device:** the first reply asks which device the owner is on (hard rule 3) and, if it differs from the last session's, reminds them to pull `main`.
- **Model advice:** the first reply says which Claude model to use and why. The Close Report recommends the model for the next session.
- **Commands advice:** follow hard rule 5: when a command (`/clear`, `/compact`, `/model`, `Esc`, `/resume`) would help, say which and why. The Close Report always says whether to `/clear` before the next session, with the reason.
- **Features:** the first reply lists the features already built and asks whether the owner wants to modify any (hard rule 4).
- **Start:** write a Session Start Report before any change (template: `documentation/phase-reports/_templates/SESSION_START.md`; save it in `documentation/phase-reports/`).
- **Open every reply with a status line**, e.g. `[P00 · Planning · 0/0 done · 0 blocked · unverified 0]`.
- **End:** Session Close Report (with Phase Progress table), update the state file (`documentation/context/CURRENT_STATE.md`), the progress log, the decisions list and `documentation/context/NEXT_SESSION_PROMPT.md`, answer
  *"Which parts did you actually run, and what are you unsure about?"*, commit, then show the continuation prompt.

## Hard rules
- **No new feature is planned, designed or built until the owner approves it** in a features doc. Propose, then wait.
- At most **one** unverified change at a time. A blocked check still counts.
- Tick checklist items in the **same commit** as the work, with evidence. Never from memory. The checklists are `documentation/phases/phase-NN-name.md`, one per phase, laid out like the Init project's.
- Test-first for anything with a correct answer (e.g. the dice roll logic); watch the test fail first.
- A green test is not a fix. Run the bot and try the command in Discord.
- The repo wins over the docs: flag conflicts, fix the doc, continue.
- Validate all user input from Discord (command options) on the bot side.
- Secrets (`DISCORD_TOKEN`, `CLIENT_ID`, any API keys) never get committed. Use `.env` (gitignored); keep `.env.example` current.
- No real user data (Discord IDs, usernames, message content) in screenshots, fixtures or logs.
- Ask the owner before: push, merge to main, force-push, history rewrite, deleting data, architecture/scope changes.
- Every folder has a README.md.

## Open decisions
Feature list, hosting, phase plan.
