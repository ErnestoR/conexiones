# 9. The app plays offline, but asks for the newest deploy first

2026-12-24 · [PR 22](https://github.com/ErnestoR/conexiones/pull/22)

## Decision

A service worker keeps the last deploy on each device, so that every published puzzle plays without a network. Each launch first asks the site which deploy is current and waits up to three seconds for it. Only then does it open the copy it has.

## Why

- **Fresh data wins over speed.** Both players must get the same daily puzzle, and that comes with the deploy ([0005](./0005-the-deploy-dates-new-puzzles.md), [0006](./0006-event-puzzles-carry-their-own-date.md)). Opening the copy first, as Workbox's precache does, shows each deploy one launch late.
- **Old and new files stay apart.** `release.json` lists the files of a deploy with their hashes. They are downloaded into a cache of their own, checked, and used only once all are there. The deploy before it is kept for a page still open on it, and an update never reloads a page under the player's hands.
- **It can be retired.** A worker outlives the site that installed it. Set `OFFLINE_PLAY` to false in `src/offline/switch.ts` and deploy: `sw.js` then deletes its caches and removes itself. Never rename or delete `sw.js`, or devices keep the worker they have.

The price: a phone without a network since the last deploy shows the daily puzzle that its copy knows, and a first visit downloads about 400 KB more once its board is there: 290 of pictures and most of the rest the other months ([0023](./0023-a-page-loads-only-the-month-that-it-shows.md)).

On iPhone, an installed app shares no saved data with Safari ([WebKit](https://webkit.org/tracking-prevention/)), so progress and stats start from zero there. That is [0002](./0002-progress-stays-on-the-device.md) at work: to the game it is one more device. On Android, the app uses Chrome's data.

## What would change our mind

- Puzzles coming from a server, which could tell every player today's puzzle without a deploy.
- A deploy so large that phones rarely download it in three seconds: puzzles would then need files of their own.
