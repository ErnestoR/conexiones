# 1. The site is static files on GitHub Pages, built with TanStack Start

2026-12-22 · [PR 1](https://github.com/ErnestoR/conexiones/pull/1)

## Decision

Every page is built ahead of time and served by GitHub Pages. There is no server. The app uses TanStack Start (React) instead of a plain HTML page with no framework.

## Why

- The user wanted the game online so that both players could open it on their phones, and chose GitHub Pages.
- Nothing in the game needs a server: puzzles ship with the site ([0003](./0003-puzzles-are-generated-locally.md)) and progress stays on the device ([0002](./0002-progress-stays-on-the-device.md)).
- The user chose TanStack to try it. No other reason is recorded.

The price: the build cannot know a player's date, so the daily puzzle is picked in the browser. A path without a page of its own gets `404.html`, a copy of the app.

## What would change our mind

- A feature that needs a server, such as progress shared between devices.
- A TanStack Start upgrade that breaks prerendering or the `/conexiones/` base path. The rules in `src/game/` import no React, so they would survive a change of framework.
