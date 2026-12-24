import { randomUUID } from "node:crypto";
import {
	link,
	mkdir,
	readdir,
	readFile,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const LOCK_FILE = /^save\.(\d+)\.lock$/;
/** A save takes milliseconds. A lock this old was left by a crash, and its process number now belongs to something else. */
const ABANDONED_MS = 60_000;

/**
 * Runs `work` while no other run that uses `dir` does the same.
 *
 * The locks are numbered. The file with the highest number holds the process
 * that has the lock, and is empty once it is done. When it is done or gone, the
 * next one creates the following number, which only one can do. The highest
 * file is never deleted, so nobody can remove a lock that is in use, and a run
 * that crashed blocks nobody.
 */
export async function withSaveLock<T>(
	dir: string,
	work: () => Promise<T>,
): Promise<T> {
	const file = await takeLock(dir);
	try {
		return await work();
	} finally {
		await writeFile(file, "");
	}
}

async function takeLock(dir: string): Promise<string> {
	await mkdir(dir, { recursive: true });
	const pathOf = (number: number) => path.join(dir, `save.${number}.lock`);
	const numbers = async () =>
		(await readdir(dir)).flatMap((name) => {
			const number = LOCK_FILE.exec(name)?.[1];
			return number === undefined ? [] : [Number(number)];
		});
	const mine = path.join(dir, `save.${process.pid}.${randomUUID()}.tmp`);
	for (;;) {
		const last = Math.max(0, ...(await numbers()));
		if (last > 0 && !(await isFree(pathOf(last)))) {
			await sleep(20);
			continue;
		}
		const taken = pathOf(last + 1);
		try {
			// Linked with its content in it, so that nobody reads a half-written lock.
			await writeFile(mine, String(process.pid));
			await link(mine, taken);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "EEXIST") {
				continue;
			}
			throw error;
		} finally {
			await rm(mine, { force: true });
		}
		const now = await numbers();
		if (Math.max(...now) > last + 1) {
			// Others had their turn since we looked, and had removed this number.
			await rm(taken, { force: true });
			continue;
		}
		for (const number of now.filter((number) => number <= last)) {
			await rm(pathOf(number), { force: true });
		}
		return taken;
	}
}

async function isFree(file: string): Promise<boolean> {
	try {
		const holder = await readFile(file, "utf8");
		const { mtimeMs } = await stat(file);
		return (
			holder === "" ||
			!isRunning(Number(holder)) ||
			Date.now() - mtimeMs > ABANDONED_MS
		);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") {
			// Another number is the highest by now.
			return false;
		}
		throw error;
	}
}

function isRunning(pid: number): boolean {
	try {
		// Signal 0 only asks whether the process is there.
		process.kill(pid, 0);
		return true;
	} catch (error) {
		return (error as NodeJS.ErrnoException).code === "EPERM";
	}
}
