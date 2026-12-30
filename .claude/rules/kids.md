---

paths:

- "src/routes/ninos*"
- "src/routes/rompecabezas*"
- "src/components/{KidsIcon,KidsHelp,entryName,EndScreen,Header,LockedPuzzle,ProgressMark,PuzzleLink,ResultsCalendar}*"
- "src/data/puzzles.ts"
- "src/game/share*"

---

# Kids section

`/ninos`, for primary school children. What it does: [kids](../skills/verify-conexiones/features/kids.md). Why it is apart: [record 17](../../docs/adr/0017-the-kids-section-shares-only-the-board.md).

- It shares with the ordinary game only the board and the settings. Ask the puzzle (`isKids`), not the address.
- No link in it leads to an ordinary puzzle, except the title. Outside it only the icon `Niños` leads there. `/rompecabezas/N` of a kids puzzle moves to `/ninos/N`.
- Its puzzles are in no ordinary day, calendar, archive, filter or `Aleatorio`, and never touch the stats or the streak, nor show them. `puzzles` in `src/data/puzzles.ts` has only the ordinary ones: keep it so.
- **It is never counted:** no visit, no event, no request, also on the way there and back.
- A puzzle is named by its day, never by its number, also in the shared text. No difficulty shows.
- A text that is hard for a child has a simpler one only here: `dibujos`, `No salió`, `Sin terminar`, `Cerrado`, `Otros días`.
- Locks and midnight work as everywhere.

Checks: `pnpm smoke kids` (`expectInKids`, `expectOutsideKids`) and `metrics`.
