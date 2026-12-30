---

paths:

- "src/components/{Game,Board,Tile,Controls,SolvedGroup,Mistakes,Toast,TipList,TipIcon,EndScreen,Confetti,Skeleton,motion,doubleTap,wordWidth,boardKeys,announcements,winSound,sound,SoundSwitch}*"
- "src/game/{engine,tips,share}*"

---

# Board, tips, end of a game, win sound

Feature pages: [play](../skills/verify-conexiones/features/play.md), [tips](../skills/verify-conexiones/features/tips.md), [end-screen](../skills/verify-conexiones/features/end-screen.md), [win-sound](../skills/verify-conexiones/features/win-sound.md).

- **Words:** none leaves its tile or breaks from 320 px up; an entry wraps only at its spaces. Bars and the end screen hold their text too. `pnpm smoke play` tries every puzzle.
- **A pictogram's label is learnt after the game.** Before that it is only the tile's `aria-label`, never visible text nor a `title`. The end screen shows each glyph with its name.
- **Keys:** the arrows move around the board and to the buttons under it, and the first one finds the board when the focus is nowhere. Every tile stays a stop of `Tab`.
- **Tips:** a double tap uses one and presses nothing else, also when the page froze or scrolled in between: count in ticks (`afterDoubleTap`), not with a clock. They open below the controls, so no button moves, and stay until their group is solved. `Pista` is never next to `Enviar` on a phone. The pair has a dashed line and a bulb, also on a selected tile.
- **After a win** the end screen opens 1.1 s after the confetti starts. **After a loss** it opens by itself once, `LOSS_END_SCREEN_MS` after the last group is in its bar, also under reduced motion; until then nothing covers the groups, nothing takes the focus, and `Ver resultado` opens it. It does not open by itself if the player opened it, left the page or has the tutorial open, and it waits for an open menu. The loss is counted and announced at once.
- A finished puzzle that is opened again shows the end screen without waiting.
- **Win sound:** once, with the confetti, on the guess that wins, and as a sample when the switch is turned on. Never on a loss, a reload or another tap; reduced motion does not mute it. Audio opens inside the tap, or phones block it. It is synthesized, closes when it ends, and a failure is silent. One setting for the whole site (`sound.ts`), which open tabs follow.
- You cannot judge how it sounds: after changing it, ask the owner to listen to `win-sound.wav`. Do not play it.

Browser tests: `pnpm smoke play`, `loss`, `tips`, `sound`.
