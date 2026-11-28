# Phase 1 — Foundation

**Objective:** A Discord bot that starts, loads slash commands and has automatic tests.
**Entry criteria:** P00 closed.
**Exit criteria:** `npm start` logs the bot in, `npm run deploy` registers commands, `npm test` runs.
**Status:** Done (100%).

- [x] P01-01 Bot starts, logs in and loads its commands — evidence 2026-11-29 (session 4): "Logged in as Movie Bot#5009 with 13 commands loaded" after every restart.
- [x] P01-02 Commands register with `npm run deploy` — evidence 2026-11-29: "Registered 13 commands to guild".
- [x] P01-03 `npm test` runs the automatic tests — evidence 2026-11-29: 139 pass, 0 fail.
- [x] P01-04 `/ping`, `/hello`, `/roll` work — marked Done in `documentation/context/CURRENT_STATE.md`; not re-checked in session 4.
- [x] P01-05 Secrets only in `.env` (gitignored), `.env.example` kept current — rule in `CLAUDE.md`; not re-checked in session 4.
