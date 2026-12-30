---

paths:

- "src/components/{Menu,menuState,LineIcon,setting,appearance,reset,EraseProgress,SoundSwitch,sound,Header,Knob}*"
- "src/routes/privacidad.tsx"

---

# Menu and settings

What it does: [menu](../skills/verify-conexiones/features/menu.md).

- The settings live here, last in the top bar of every page, one set for both sections. Each item has a flat icon in the color of its text, and what is chosen has a mark, not only a color.
- It stays open after a choice. While it is open no arrow reaches the board, a tap outside presses nothing, and the end screen waits. It scrolls on a low screen.
- **Light or dark** is what the player chose or, with `Sistema`, what the device has now, in every open tab. No page is drawn in the other colors first: the script `PAINT_FIRST` in its head sets them before anything else, so it can use nothing from outside itself.
- **`Borrar progreso`** deletes every game and the stats of both sections and nothing else: the tutorials that were seen, the sound, the colors and whether the device counts stay. It asks first, with the focus on `Cancelar`, and a double tap erases nothing. The kids section's menu does not have it, nor `Privacidad`. How saves stay safe from old tabs: [game-logic.md](./game-logic.md).
- **`/privacidad`** is the one place that says what stays on the device and what is counted. Every sentence is true of `src/metrics/` and of GoatCounter's privacy policy: change it together with them. It says nothing about the owner.

Checks: `pnpm smoke menu`, and `a11y` for its keys.
