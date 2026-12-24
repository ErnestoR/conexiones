/**
 * What one deploy is made of, and the copies of it kept on the device. Only the
 * service worker uses the store; `scripts/build-offline.ts` writes the list.
 *
 * A release is kept whole or not at all: it is downloaded into a cache of its
 * own, and only once every file is there does it become the one that is played.
 */

/** `release.json`: every file the app needs, by its path under the site's base, with its hash. */
export interface Release {
	/** Changes when any of the files does. */
	id: string;
	/** Hashes as `fetch` checks them: `sha256-...`. */
	files: Readonly<Record<string, string>>;
}

export const RELEASE_FILE = "release.json";
/** The page for `/`, with the board's placeholder in it. */
export const HOME_PAGE = "index.html";
/** The page for every other URL, which the router fills in; GitHub Pages serves it for unknown ones. */
export const SHELL_PAGE = "404.html";
/** Files under this folder have their hash in their name, so a copy is never out of date. */
export const HASHED_FOLDER = "assets/";

/** Every cache of ours starts like this. The site shares its origin, and so its caches, with the user's other GitHub Pages. */
const CACHE_PREFIX = "conexiones-";
/** Holds the list of kept releases, newest first. Rename it when `Release` changes shape: caches with other names are deleted. */
const LIST_CACHE = `${CACHE_PREFIX}releases`;
const LIST_KEY = "kept.json";
/** The newest one, and the one before it for a page that is still open on it. */
const KEPT = 2;
/** A download this slow has failed; the next launch goes on where it stopped. */
const DOWNLOAD_MS = 60_000;

const cacheOf = (release: Release) => `${CACHE_PREFIX}release-${release.id}`;

interface StoreOptions {
	caches: CacheStorage;
	fetch: typeof fetch;
	/** The site's base as a full URL, ending in a slash. */
	base: string;
}

export function openReleases({ caches, fetch, base }: StoreOptions) {
	const urlOf = (file: string) => new URL(file, base).href;

	/** The releases that are complete on this device, newest first. */
	async function kept(): Promise<Release[]> {
		const list = await caches.open(LIST_CACHE);
		const saved = await list.match(urlOf(LIST_KEY));
		return saved ? ((await saved.json()) as Release[]) : [];
	}

	async function published(): Promise<Release> {
		const response = await fetch(urlOf(RELEASE_FILE), {
			cache: "no-store",
			signal: AbortSignal.timeout(DOWNLOAD_MS),
		});
		// A network that wants a login first answers with a page of its own, which does not parse.
		const release = (await response.json()) as Release;
		if (!response.ok || !release.id || !release.files)
			throw new Error("not a release list");
		return release;
	}

	/** One file of a release, from the network. The hash rejects anything from another deploy. */
	async function download(release: Release, file: string): Promise<Response> {
		const response = await fetch(urlOf(file), {
			integrity: release.files[file],
			cache: file.startsWith(HASHED_FOLDER) ? "default" : "no-cache",
			signal: AbortSignal.timeout(DOWNLOAD_MS),
		});
		if (!response.ok) throw new Error(`${file}: ${response.status}`);
		return response;
	}

	async function copyIn(
		releases: readonly Release[],
		file: string,
		hash?: string,
	): Promise<Response | undefined> {
		for (const release of releases) {
			const known = release.files[file];
			if (known === undefined || (hash !== undefined && known !== hash))
				continue;
			const cache = await caches.open(cacheOf(release));
			const copy = await cache.match(urlOf(file));
			if (copy) return copy;
		}
		return undefined;
	}

	/** Downloads what is missing of a release; unchanged files come from the ones already kept. */
	async function complete(release: Release, from: Release[]): Promise<void> {
		const cache = await caches.open(cacheOf(release));
		const stored = new Set((await cache.keys()).map(({ url }) => url));
		const missing = Object.keys(release.files).filter(
			(file) => !stored.has(urlOf(file)),
		);
		await Promise.all(
			missing.map(async (file) =>
				cache.put(
					urlOf(file),
					(await copyIn(from, file, release.files[file])) ??
						(await download(release, file)),
				),
			),
		);
	}

	/** Deletes every cache of ours except those of `releases`. */
	async function sweep(releases: readonly Release[]): Promise<void> {
		const wanted = new Set([LIST_CACHE, ...releases.map(cacheOf)]);
		await deleteCaches(caches, (name) => !wanted.has(name));
	}

	async function bringUpToDate(): Promise<Release> {
		const release = await published();
		const before = await kept();
		await complete(release, before);
		if (before[0]?.id !== release.id) {
			const now = [
				release,
				...before.filter(({ id }) => id !== release.id),
			].slice(0, KEPT);
			const list = await caches.open(LIST_CACHE);
			await list.put(urlOf(LIST_KEY), new Response(JSON.stringify(now)));
			await sweep(now);
		}
		return release;
	}

	let running: Promise<Release> | null = null;

	return {
		/**
		 * Makes the release that is online now the newest one kept, and returns it.
		 * Rejects, changing nothing that is played, when it cannot be had whole.
		 */
		refresh(): Promise<Release> {
			running ??= bringUpToDate().finally(() => {
				running = null;
			});
			return running;
		},
		/** A file as the newest release that has it knows it. */
		async read(file: string): Promise<Response | undefined> {
			return copyIn(await kept(), file);
		},
	};
}

/** Deletes the caches of ours that `which` picks; by default all of them. */
export async function deleteCaches(
	caches: CacheStorage,
	which: (name: string) => boolean = () => true,
): Promise<void> {
	const names = await caches.keys();
	await Promise.all(
		names
			.filter((name) => name.startsWith(CACHE_PREFIX) && which(name))
			.map((name) => caches.delete(name)),
	);
}
