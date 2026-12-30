import type * as z from "zod/mini";

/**
 * What is saved on the device, and saving over it without losing what this
 * version of the game cannot read (docs/adr/0027). One rule for every key:
 *
 * - **All of it can be read:** the new value takes its place.
 * - **From a newer version** (`v` over 1): it stays as it is, and nothing is
 *   saved there. An older tab or an older deploy cannot know what it would lose.
 * - **Damaged, or only partly odd:** the game goes on with what is good in it,
 *   if anything is. Before the first save over it, it is set aside whole.
 */

const PREFIX = "conexiones:";

/** Under `puzzle:`, because `Borrar progreso` deletes all of that, also in a tab from before anything was set aside. */
const ASIDE = "puzzle:aside:";

export interface Found<T> {
	/** Undefined when there is nothing, or nothing that can be read. */
	readonly value?: T | undefined;
	/** There is more than `value` says. */
	readonly odd?: boolean;
	/** A newer version of the game saved it. */
	readonly newer?: boolean;
}

export function storage(): Storage | null {
	try {
		return typeof window !== "undefined" ? window.localStorage : null;
	} catch {
		return null;
	}
}

/** Whether it is saved. It is not when the storage is full or blocked: the game still works for this session. */
export function write(key: string, value: string): boolean {
	try {
		storage()?.setItem(PREFIX + key, value);
		return true;
	} catch {
		return false;
	}
}

const read = (key: string) => storage()?.getItem(PREFIX + key) ?? null;

/** `rescue` gets a save with something odd in it, and gives what the game can go on with. */
export function find<T>(
	key: string,
	schema: z.ZodMiniType<T>,
	rescue?: (saved: Record<string, unknown>) => T | undefined,
): Found<T> {
	const raw = read(key);
	if (!raw) return {};
	try {
		const saved = JSON.parse(raw);
		const { success, data } = schema.safeParse(saved);
		if (success) return { value: data };
		if (saved?.v > 1) return { newer: true };
		return { odd: true, value: rescue?.(Object(saved)) };
	} catch {
		return { odd: true };
	}
}

/** Keeps what is at `key` under another one, once. False when there is no room for it. */
function setAside(key: string): boolean {
	const raw = read(key);
	for (let n = 1; ; n++) {
		const place = `${ASIDE}${key}:${n}`;
		const there = read(place);
		if (there === raw) return true;
		if (there === null) return write(place, raw as string);
	}
}

/** Saves over what was `found` there, unless that would lose it. */
export function replace(
	key: string,
	{ odd, newer }: Found<unknown>,
	value: unknown,
): void {
	if (!newer && (!odd || setAside(key))) write(key, JSON.stringify(value));
}
