import { spawnSync } from "node:child_process";
import { mkdir, readdir, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { beforeEach, describe, expect, it } from "vitest";
import { withSaveLock } from "../src/persistence/lock.js";
import { createTempDirs } from "./helpers.js";

let dir: string;
beforeEach(async () => {
	dir = path.join((await createTempDirs()).root, "staging");
	await mkdir(dir);
});

/** Leaves the lock as a process that took it would. */
async function leftBy(pid: number | undefined): Promise<string> {
	const file = path.join(dir, "save.7.lock");
	await writeFile(file, String(pid));
	return file;
}

describe("withSaveLock", () => {
	it("lets one in at a time, and leaves one empty file", async () => {
		let inside = 0;
		const seen: number[] = [];
		await Promise.all(
			Array.from({ length: 12 }, () =>
				withSaveLock(dir, async () => {
					inside += 1;
					seen.push(inside);
					await sleep(2);
					inside -= 1;
				}),
			),
		);
		expect(seen).toEqual(Array(12).fill(1));
		expect(await readdir(dir)).toEqual(["save.12.lock"]);
	});

	it("lets go when the work fails", async () => {
		const failing = withSaveLock(dir, async () => {
			throw new Error("disk full");
		});
		await expect(failing).rejects.toThrow("disk full");
		expect(await withSaveLock(dir, async () => "next")).toBe("next");
	});

	it("takes over from a run that crashed", async () => {
		await leftBy(spawnSync(process.execPath, ["-e", ""]).pid);
		expect(await withSaveLock(dir, async () => "next")).toBe("next");
	});

	it("takes over when the crashed run's process number is somebody else's now", async () => {
		const file = await leftBy(process.pid);
		const before = new Date(Date.now() - 120_000);
		await utimes(file, before, before);
		expect(await withSaveLock(dir, async () => "next")).toBe("next");
	});

	it("waits for a run that is saving", async () => {
		const file = await leftBy(process.pid);
		let entered = false;
		const waiting = withSaveLock(dir, async () => {
			entered = true;
		});
		await sleep(80);
		expect(entered).toBe(false);
		await writeFile(file, "");
		await waiting;
		expect(entered).toBe(true);
	});
});
