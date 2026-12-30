import { describe, expect, it } from "vitest";
import { isPlayerKey } from "./useLastInput";

const press = (key: string, ...held: ("altKey" | "ctrlKey" | "metaKey")[]) =>
	isPlayerKey({
		key,
		altKey: held.includes("altKey"),
		ctrlKey: held.includes("ctrlKey"),
		metaKey: held.includes("metaKey"),
	});

describe("isPlayerKey", () => {
	it("counts the keys that play, and `Option` + `Tab`, which Safari needs", () => {
		for (const key of ["Tab", "ArrowDown", "Enter", " ", "Escape"])
			expect(press(key), key).toBe(true);
		expect(press("Tab", "altKey")).toBe(true);
	});

	it("does not count a modifier alone, nor a shortcut", () => {
		expect(press("Meta", "metaKey")).toBe(false);
		expect(press("Control", "ctrlKey")).toBe(false);
		expect(press("Alt", "altKey")).toBe(false);
		expect(press("Shift")).toBe(false);
		expect(press("c", "metaKey")).toBe(false);
		expect(press("Tab", "ctrlKey")).toBe(false);
		expect(press("ArrowLeft", "altKey")).toBe(false);
	});
});
