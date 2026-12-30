---

paths:

- "src/metrics/**"
- "src/routes/privacidad.tsx"

---

# What the site counts

What is sent, and how to test it: [metrics](../skills/verify-conexiones/features/metrics.md). Why, and the list of names: [record 24](../../docs/adr/0024-visits-and-games-are-counted-by-a-sender-of-our-own.md).

- It counts visits to three pages and, by type, the puzzles started, won, lost and ended with tips. Nothing else: no number, word, category or clue, no guess, save or streak, nothing that tells players apart, no cookie, and nothing kept on the device to count.
- A new count is a new name in `counts.ts`, never a detail of a player. A name that is on the dashboard never changes.
- **The kids section is never counted.** The pages that count are a list, so that a new route counts nothing until somebody adds it.
- A puzzle counts once on a device; a reload, an old result or a second tab adds nothing.
- Only the published site counts, by its whole address: no local build, preview, frame, test or browser that a script drives. **No test reaches the real counter.**
- The game never waits for a count nor notices a lost one. The first goes out after the board is there, and none is kept for later.
- A device is left out with `Contar este dispositivo` on `/privacidad` or `#toggle-goatcounter`. Change that page whenever you change what is counted.

Check: `pnpm smoke metrics`.
