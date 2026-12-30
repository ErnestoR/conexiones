---

paths:

- "scripts/{smoke.ts,smoke/**}"
- "scripts/{silent-browser,spoilers,pages-server,time-limit}*"
- "src/game/fixtures.ts"

---

# Browser tests

How to run and drive them: the [`verify-conexiones`](../skills/verify-conexiones/SKILL.md) skill, and the feature's page for what a journey looks at.

- `scripts/smoke.ts` is very long: search for the journey's name and read only that part.
- **Open every browser with `openBrowser`,** in throwaway scripts too, in Chromium and WebKit, with or without a window. Test the sound by what the page schedules or by an offline render, never aloud.
- **No request reaches the real counter.** Chromium from `openBrowser` cannot find it; in WebKit, route `*.goatcounter.com` yourself.
- **The log is public.** A failure names a word by its place (`‹#12 blue word 3›`, `scripts/spoilers.ts`), never the word. Journeys whose screenshots are shared run on invented puzzles (`openKidsSite`).
- A test looks at what a player sees, by the player's path. Never weaken an assertion to make it pass: find out if the game or the test is wrong.
- Pin the day (`page.clock`), and take what to expect from `puzzles/` through the app's own functions, so that new puzzles break nothing.
- **A journey has 4 minutes** (`JOURNEY_LIMIT_MS`). One that hangs is stopped, and the log has its name, what its pages showed and the line where it waited. One that is only slow is too long: split it.
- A part added to `PARTS` gets its job in CI by itself.
