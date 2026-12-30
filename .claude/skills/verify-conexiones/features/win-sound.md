# Win sound

Solving the fourth group plays one short celebration: a party popper as the confetti bursts, then a marimba jingle, about 1.7 s in all. A switch in the menu turns it on and off. It is synthesized with Web Audio (`src/components/winSound.ts`); there is no audio file.

## Sub-features

- Plays once per win, at the moment the confetti mounts. Silent on a loss, a wrong or repeated guess, `Mezclar`, tile taps, and when a finished puzzle is opened or reloaded.
- `prefers-reduced-motion` removes the confetti, not the sound: it plays as the last bar appears.
- The switch is named `Sonido al ganar`, on by default, saved as `conexiones:sound`. It is the first item of the [menu](./menu.md) (`role="menuitemcheckbox"`) on every page, in both sections, and a speaker button (`role="switch"`) in the top right corner of the end screen, which covers the bar; both show the same state (`aria-checked`), and there is one setting for both sections. Another open tab follows it without a reload. Off shows a crossed-out speaker.
- Turning it on plays the whole sound once as a sample. Turning it off silences one that is playing.
- Where the browser has the Audio Session API (Safari 16.4 and later) the page asks for `ambient`: it mixes with music from other apps and follows the iPhone's silent switch.
- Without audio, or when the browser refuses it, the game goes on with a clean console.

## How to get to it (user POV)

Win a puzzle. To hear it without solving one, open the menu at the top of any page and tap `Sonido al ganar` twice: off, then on.

## Driving it with Playwright

- Switch: on the end screen `getByRole("switch", { name: "Sonido al ganar", exact: true })`; in the menu `soundItem(page)`, after `openMenu(page)`. `tapSound(page)` opens the menu, taps it and closes the menu. Read `aria-checked`.
- Place: `soundInMenuJourney` finds it in the menu, turns it off in the kids section and on in the ordinary game, and reloads after each.
- Calls: `context.addInitScript(recordAudio)` fills `window.audioLog` from each page load: `opened` has the event being handled when an `AudioContext` was created (it must be `click`), `played` the context's state when a sound started (it must be `running`). `expectSounds(page, n, when)` asserts both; `untilPlayed(page)` waits for the first.
- Timing: with the clock paused, right before `BOUNCE_TOTAL_MS + MOTION.move + MOTION.merge` audio is open and nothing has played; right after, the confetti and the sound are both there.
- Render: `winSoundRender` hands the page an `OfflineAudioContext`, flips the switch, and checks the samples for clipping, length, loudness (BS.1770) and silence at both ends. It writes `win-sound.wav` to `EVIDENCE_DIR`; after changing a level or a note, ask the user to listen to it, and do not play it yourself.

## Gotchas

- Nobody hears a test browser, and nobody may: open it with `openBrowser`. Chromium gets `--mute-audio`, which feeds the speakers zeros. WebKit has no such option, so there an init script puts a gain of zero before the speakers. In both, audio runs on time, so what is scheduled and when can be checked as usual.
- The render proves level and length, not that it sounds good. That is for a person to say, with `win-sound.wav`.
- The smoke browser starts with `--autoplay-policy=user-gesture-required`, but Chromium stays permissive for a few seconds after a tap, while an iPhone wants audio opened in the tap itself. That is why the journeys check the event, not only that it played.
- The silent switch, mixing with other apps and Bluetooth delay need a real phone.
