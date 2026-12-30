---

paths:

- "src/components/{Tutorial,tutorialScenes,HelpPanel,KidsHelp,KeyboardHelp,InstallHelp,instructions}*"
- "src/data/demos*"
- "src/game/{tutorial,firstVisit}*"

---

# Tutorial and rules in writing

What it does: [tutorial](../skills/verify-conexiones/features/tutorial.md). Why it is a demo: [record 18](../../docs/adr/0018-the-tutorial-is-a-demo-that-plays-itself.md).

- It opens by itself once in each section, over the first puzzle that somebody opens, and never where a save has a guess or a tip. It counts as seen when it opens.
- It changes no game, stats or streak, makes no sound, and closing it gives back the same board. The rules in writing are one tap away and say the same.
- It uses the game's own engine, board, buttons, tips and calendar, never a copy or a picture.
- At most 90 s to its last scene, 100 s for kids, with time to read every word at 180 a minute, or 110. All of it fits at 320 × 480 and with large letters.
- It can be paused and stops out of sight. Opened or moved with a key it waits for `Siguiente`; under reduced motion nothing in it runs.
- **A demo's board is like no real puzzle:** no group has the category or three entries of a real one, which `demos.test.ts` checks, nor its idea, which only you can. When a new puzzle breaks this, change the demo.
- The kids demos have no wordplay and say nothing about the ordinary game.
- The install help stays at the end of the rules, is never a banner or a pop-up, and is hidden in the installed app.

Checks: `tutorialScenes.test.ts` (times), `pnpm smoke tutorial`; `pnpm smoke kids` reads what the tiles are called.
