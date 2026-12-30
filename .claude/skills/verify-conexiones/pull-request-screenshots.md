# Screenshots in the pull request

A pull request that changes what players see shows it in its description, under `## What changed`: before and after where that helps, light and dark if they differ.

- **Only invented puzzles.** The repo is public and the owner plays the real ones. `pnpm smoke kids` leaves a site in `dist/kids-<PORT>/dist/client` whose last two ordinary puzzles, one of words and one of pictures, and all kids puzzles are invented; the others in it are real. Their boards are the two in `src/game/fixtures.ts`, and `src/data/demos.test.ts` fails when a group of theirs has the category or three entries of a real one. A board of your own needs the same check, and that no group shares its idea with a real one, which no test sees. For the "before", build `main` with the same invented files in its `puzzles/`.
- **Look at each image before you upload it.** It is public from then on and cannot really be taken back. No folders of this Mac, names or email addresses in an image, its file name or its alt text.
- Small files: a phone's 390 px, cut to what changed. The alt text says what is to be seen.

`gh` uploads them (`--attach`, in 2.106 and later), so no image goes into the repo. Write the description in `body.md`, beside the images, with Markdown links, in a table if there is a before and an after:

```md
|       | Before                                            | After                                               |
| ----- | ------------------------------------------------- | --------------------------------------------------- |
| Light | ![A thin line around the tile](./ring-before.png) | ![A thicker ring around the tile](./ring-after.png) |
```

In that folder, the first command uploads the files and puts their addresses in the links; the second makes them 300 px wide:

```sh
gh pr edit <number> --body-file body.md --attach ./ring-before.png --attach ./ring-after.png
gh pr view <number> --json body -q .body | perl -pe 's/!\[(.*?)\]\((\S+?)\)/<img width="300" alt="$1" src="$2">/g' | gh pr edit <number> --body-file -
```

`gh` does not see an `<img>` in `body.md`: it leaves that one broken and adds the image at the end. Then open the pull request's page and see that every image loads.
