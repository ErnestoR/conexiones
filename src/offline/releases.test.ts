import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteCaches, openReleases, type Release } from "./releases";

const BASE = "https://example.test/conexiones/";
const hash = (body: string) =>
	`sha256-${createHash("sha256").update(body).digest("base64")}`;

/** The browser's caches, in memory: what the store uses of them. */
function memoryCaches() {
	const all = new Map<string, Map<string, string>>();
	const state = {
		full: false,
		/** Caches whose files cannot be read. */
		damaged: new Set<string>(),
	};
	const open = async (name: string) => {
		const cache = all.get(name) ?? new Map<string, string>();
		all.set(name, cache);
		return {
			keys: async () => [...cache.keys()].map((url) => ({ url })),
			match: async (url: string) => {
				if (state.damaged.has(name)) throw new Error("cannot be read");
				const body = cache.get(url);
				return body === undefined ? undefined : new Response(body);
			},
			put: async (url: string, response: Response) => {
				if (state.full) throw new Error("QuotaExceededError");
				cache.set(url, await response.text());
			},
		};
	};
	return {
		all,
		state,
		storage: {
			open,
			keys: async () => [...all.keys()],
			delete: async (name: string) => {
				state.damaged.delete(name);
				return all.delete(name);
			},
		} as unknown as CacheStorage,
	};
}

/** A deploy: its files, and the list that names them. */
function deploy(
	built: number,
	files: Record<string, string>,
): Record<string, string> {
	const hashes = Object.fromEntries(
		Object.entries(files).map(([file, body]) => [file, hash(body)]),
	);
	const release: Release = {
		id: hash(JSON.stringify(hashes)),
		built,
		files: hashes,
	};
	return { ...files, "release.json": JSON.stringify(release) };
}

const FIRST = deploy(1, {
	"index.html": "home 1",
	"assets/app-1.js": "app 1",
	"assets/font.woff2": "font",
});
const SECOND = deploy(2, {
	"index.html": "home 2",
	"assets/app-2.js": "app 2",
	"assets/font.woff2": "font",
});
const THIRD = deploy(3, { "index.html": "home 3", "assets/app-3.js": "app 3" });

let online: Record<string, string> | null;
let downloads: string[];
/** Files whose requests get no answer, ever. */
let lost: string[];
let caches: ReturnType<typeof memoryCaches>;
let releases: ReturnType<typeof openReleases>;

beforeEach(() => {
	online = FIRST;
	downloads = [];
	lost = [];
	caches = memoryCaches();
	const fetch = async (url: string, options?: RequestInit) => {
		const file = url.slice(BASE.length);
		downloads.push(file);
		if (!online) throw new TypeError("Failed to fetch");
		if (lost.includes(file))
			return new Promise<Response>((_, reject) => {
				options?.signal?.addEventListener("abort", () =>
					reject(new DOMException("aborted", "AbortError")),
				);
			});
		const body = online[file];
		if (options?.integrity && options.integrity !== hash(body ?? "not found"))
			throw new TypeError("integrity");
		return new Response(body ?? "not found", {
			status: body === undefined ? 404 : 200,
		});
	};
	releases = openReleases({
		caches: caches.storage,
		fetch: fetch as typeof globalThis.fetch,
		base: BASE,
	});
});

afterEach(() => {
	vi.useRealTimers();
});

const read = async (file: string) => (await releases.read(file))?.text();

describe("releases kept on the device", () => {
	it("has nothing before the first download", async () => {
		expect(await read("index.html")).toBeUndefined();
	});

	it("reads every file with the network gone", async () => {
		await releases.refresh();
		online = null;
		await expect(releases.refresh()).rejects.toThrow();
		expect(await read("index.html")).toBe("home 1");
		expect(await read("assets/app-1.js")).toBe("app 1");
	});

	it("asks only for the list when nothing changed", async () => {
		await releases.refresh();
		downloads = [];
		await releases.refresh();
		expect(downloads).toEqual(["release.json"]);
	});

	it("moves to a new deploy, downloading only what changed", async () => {
		await releases.refresh();
		online = SECOND;
		downloads = [];
		await releases.refresh();
		expect(downloads.sort()).toEqual([
			"assets/app-2.js",
			"index.html",
			"release.json",
		]);
		expect(await read("index.html")).toBe("home 2");
	});

	it("keeps the files of the release before for a page still open on it, and drops older ones", async () => {
		await releases.refresh();
		online = SECOND;
		await releases.refresh();
		expect(await read("assets/app-1.js")).toBe("app 1");
		online = THIRD;
		await releases.refresh();
		expect(await read("assets/app-1.js")).toBeUndefined();
		expect(await read("assets/app-2.js")).toBe("app 2");
		expect(caches.all.size).toBe(3);
	});

	it("goes back when the site does", async () => {
		await releases.refresh();
		online = SECOND;
		await releases.refresh();
		online = deploy(3, {
			"index.html": "home 1",
			"assets/app-1.js": "app 1",
			"assets/font.woff2": "font",
		});
		await releases.refresh();
		expect(await read("index.html")).toBe("home 1");
	});

	it("does not go back to a deploy that a slow server still answers with", async () => {
		await releases.refresh();
		online = SECOND;
		await releases.refresh();
		online = FIRST;
		const { newest } = await releases.refresh();
		expect(newest.files).toHaveProperty("assets/app-2.js");
		expect(await read("index.html")).toBe("home 2");
	});

	it.each([
		["a file is missing", { "assets/app-2.js": undefined }],
		["a file is from another deploy", { "index.html": "home 1" }],
	])("stays on the old release, whole, while %s", async (_, broken) => {
		await releases.refresh();
		online = { ...SECOND, ...broken } as Record<string, string>;
		await expect(releases.refresh()).rejects.toThrow();
		expect(await read("index.html")).toBe("home 1");
		expect(await read("assets/app-2.js")).toBeUndefined();

		online = SECOND;
		downloads = [];
		await releases.refresh();
		expect(await read("index.html")).toBe("home 2");
		expect(downloads).toHaveLength(2);
	});

	it("does not take a Wi-Fi login page for a release", async () => {
		await releases.refresh();
		online = { "release.json": "<!doctype html>" };
		await expect(releases.refresh()).rejects.toThrow();
		expect(await read("index.html")).toBe("home 1");
	});

	it("downloads a file that went missing on the device", async () => {
		const { newest } = await releases.refresh();
		caches.all.get(`conexiones-release-${newest.id}`)?.clear();
		await releases.refresh();
		expect(await read("assets/app-1.js")).toBe("app 1");
	});

	it("shares one download between requests that come together", async () => {
		await Promise.all([releases.refresh(), releases.refresh()]);
		expect(downloads.filter((file) => file === "index.html")).toHaveLength(1);
	});

	it("asks again when the request before never got an answer", async () => {
		await releases.refresh();
		online = SECOND;
		lost = ["release.json"];
		void releases.refresh().catch(() => undefined);
		lost = [];
		await releases.refresh();
		expect(await read("index.html")).toBe("home 2");
	});

	it("starts a stuck download again, with only the files still missing", async () => {
		vi.useFakeTimers();
		await releases.refresh();
		online = SECOND;
		lost = ["assets/app-2.js"];
		const stuck = expect(releases.refresh()).rejects.toThrow();
		await vi.advanceTimersByTimeAsync(11_000);
		lost = [];
		downloads = [];
		await releases.refresh();
		await stuck;
		expect(downloads).toEqual(["release.json", "assets/app-2.js"]);
		expect(await read("assets/app-2.js")).toBe("app 2");
	});

	it("says so when a new deploy does not fit on the device, and keeps the old one whole", async () => {
		await releases.refresh();
		online = SECOND;
		caches.state.full = true;
		const { newest, kept } = await releases.refresh();
		expect(kept).toBe(false);
		expect(newest.files).toHaveProperty("assets/app-2.js");
		expect(await read("index.html")).toBe("home 1");
		caches.state.full = false;
		expect((await releases.refresh()).kept).toBe(true);
		expect(await read("index.html")).toBe("home 2");
	});

	it.each(["the files", "the list"])(
		"starts over when %s on the device cannot be read",
		async (what) => {
			const { newest } = await releases.refresh();
			caches.state.damaged.add(
				what === "the list"
					? "conexiones-releases"
					: `conexiones-release-${newest.id}`,
			);
			expect(await read("index.html")).toBeUndefined();
			await releases.refresh();
			expect(await read("index.html")).toBe("home 1");
		},
	);

	it("never touches the caches of the other sites on the same origin", async () => {
		await caches.storage.open("another-site");
		await releases.refresh();
		online = SECOND;
		await releases.refresh();
		await deleteCaches(caches.storage);
		expect([...caches.all.keys()]).toEqual(["another-site"]);
	});
});
