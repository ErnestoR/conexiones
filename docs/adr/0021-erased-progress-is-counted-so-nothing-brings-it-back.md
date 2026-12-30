# 21. Erased progress is counted, so nothing brings it back

2026-12-29 · [PR 56](https://github.com/ErnestoR/conexiones/pull/56)

## Decision

`Borrar progreso` deletes every game and the stats, of the ordinary game and of the kids section, and then adds one to a number on the device, `conexiones:resets`.

- A game saves only while the number is the one that it opened with (`openProgress`, the only way to save progress).
- Every saved game carries the number, and one with a lower number is not loaded. If the number on the device is lost or damaged it counts as zero, and every game loads.
- The open puzzle starts again when the number changes, in every tab.
- The kids section has no `Borrar progreso`. In the ordinary menu it asks first, and the question names the kids section too.

## Why

- Deleting is not enough. A game that is open in another tab holds all its guesses, and saves them all again with the next one.
- The browser tells other tabs of a change a little late, one key at a time. In a test a tab heard of the reset, still read the old game, and wrote it back. So the number is written last, and a saved game says which count it belongs to.
- The user asked for one button that erases all progress but the tutorials, and for none in the kids section, where a child could press it by accident. So the question has to say that the kids section's games go too.

The price: the number stays on the device for good. A game saved before this has none, which counts as zero, so nobody loses progress to the update.

## What would change our mind

- Progress that is kept somewhere else than on the device ([0002](./0002-progress-stays-on-the-device.md)): the server would have to know of the reset.
