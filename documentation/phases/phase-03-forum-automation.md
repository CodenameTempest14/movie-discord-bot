# Phase 3 — Forum automation (`/setup`, `/addmovie`, SQLite)

**Objective:** Create movie posts in the server's forum automatically and remember them.
**Entry criteria:** P02 closed.
**Exit criteria:** `/addmovie` creates a tagged post with ratings and poster, the same movie is not posted twice, and the allowed roles are enforced.
**Status:** Done (100%).

- [x] P03-01 `/setup forum role1 [role2]` saves the forum and the allowed roles — marked Done; in use on the real server (2026-11-29: Thesis-Member and Gamers).
- [x] P03-02 `/addmovie` creates the forum post with tag, ratings and poster — marked Done; the real forum flow was verified in sessions 2-3.
- [x] P03-03 The same movie is not posted twice (stored in SQLite) — marked Done; not re-checked in session 4.
