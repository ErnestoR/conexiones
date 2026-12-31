---

paths:

- "scripts/{smoke.ts,smoke/**}"
- "scripts/{silent-browser,spoilers,pages-server,time-limit}*"
- "src/game/fixtures.ts"

---

# Browser tests

How to run and drive them: the [`verify-conexiones`](../skills/verify-conexiones/SKILL.md) skill, and the feature's page for what a journey looks at.

- **Open only the part you need:** `scripts/smoke/<part>.ts` has the journeys of `pnpm smoke <part>` and the helpers that only they use. What several parts use is in `scripts/smoke/shared/`, one file for each subject: search it for a name.
- **A new journey** goes in the file of its part, and in the `JOURNEYS` at its top. A helper moves to `shared/` when a second part needs it: a part never imports another.
- **Open every browser with `openBrowser`,** in throwaway scripts too, in Chromium and WebKit, with or without a window. Test the sound by what the page schedules or by an offline render, never aloud.
- **No request reaches the real counter.** Chromium from `openBrowser` cannot find it; in WebKit, route `*.goatcounter.com` yourself.
- **The log is public.** A failure names a word by its place (`‹#12 blue word 3›`, `scripts/spoilers.ts`), never the word. Journeys whose screenshots are shared run on invented puzzles (`openKidsSite`).
- A test looks at what a player sees, by the player's path. Never weaken an assertion to make it pass: find out if the game or the test is wrong.
- Pin the day (`page.clock`), and take what to expect from `puzzles/` through the app's own functions, so that new puzzles break nothing.
- **A journey has 4 minutes** (`JOURNEY_LIMIT_MS`). One that hangs is stopped, and the log has its name, what its pages showed and the line where it waited. One that is only slow is too long: split it.
- A new part is a file in `scripts/smoke/`, imported and added to `PARTS` in `scripts/smoke.ts`. It gets its job in CI by itself.
