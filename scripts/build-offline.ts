// Last step of `pnpm build`: gives dist/client what the app needs to work
// offline. Writes 404.html (the SPA shell), sw.js (the service worker, or the
// one that removes it when `OFFLINE_PLAY` is off) and release.json (every file
// of this build that the worker keeps, with its hash).
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "vite";
import {
	HASHED_FOLDER,
	HOME_PAGE,
	RELEASE_FILE,
	type Release,
	SHELL_PAGE,
} from "../src/offline/releases.ts";
import { OFFLINE_PLAY } from "../src/offline/switch.ts";

const ROOT = join(import.meta.dirname, "..");
const hash = (content: string | Buffer) => createHash("sha256").update(content);

/** The release in a built site. The puzzles' own pages are left out: they weigh more than the app, and the shell opens every puzzle. */
export function releaseOf(site: string): Release {
	const paths = [
		HOME_PAGE,
		SHELL_PAGE,
		// Safari asks for the manifest on every page, and would wait for a network that does not answer.
		"manifest.webmanifest",
		"favicon.svg",
		...readdirSync(join(site, HASHED_FOLDER))
			.sort()
			.map((name) => `${HASHED_FOLDER}${name}`),
	];
	const files = Object.fromEntries(
		paths.map((path) => [
			path,
			`sha256-${hash(readFileSync(join(site, path))).digest("base64")}`,
		]),
	);
	const id = hash(JSON.stringify(files)).digest("hex").slice(0, 12);
	return { id, built: Date.now(), files };
}

export function writeRelease(site: string): Release {
	const release = releaseOf(site);
	writeFileSync(join(site, RELEASE_FILE), JSON.stringify(release));
	return release;
}

/** Bundles a worker as the site's `sw.js`. */
export async function buildWorker(
	worker: "play" | "retire",
	site: string,
): Promise<void> {
	await build({
		root: ROOT,
		configFile: false,
		publicDir: false,
		logLevel: "warn",
		build: {
			outDir: site,
			emptyOutDir: false,
			rolldownOptions: {
				input: join(ROOT, "src", "offline", "worker", `${worker}.ts`),
				output: { format: "iife", entryFileNames: "sw.js" },
			},
		},
	});
}

if (import.meta.main) {
	const site = join(ROOT, "dist", "client");
	renameSync(join(site, "_shell.html"), join(site, SHELL_PAGE));
	const { id, files } = writeRelease(site);
	await buildWorker(OFFLINE_PLAY ? "play" : "retire", site);
	console.log(
		`✔ release ${id}: ${Object.keys(files).length} files to play offline; sw.js ${OFFLINE_PLAY ? "keeps them" : "removes itself"}`,
	);
}
