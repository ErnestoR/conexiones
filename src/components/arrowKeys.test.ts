import { expect, it } from "vitest";
import { alongButtons } from "./arrowKeys";

it("left and right skip the buttons that cannot be pressed", () => {
	const buttons = [true, false, true, false];
	expect(alongButtons("ArrowRight", 0, buttons)).toBe(2);
	expect(alongButtons("ArrowLeft", 2, buttons)).toBe(0);
	expect(alongButtons("ArrowRight", 2, buttons)).toBe(-1);
	expect(alongButtons("ArrowLeft", 0, buttons)).toBe(-1);
	expect(alongButtons("ArrowDown", 0, buttons)).toBe(-1);
	// A button that went off keeps the focus, and is no trap.
	expect(alongButtons("ArrowLeft", 1, buttons)).toBe(0);
	expect(alongButtons("ArrowRight", 1, buttons)).toBe(2);
});
