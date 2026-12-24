import { beforeEach, describe, expect, it, vi } from "vitest";
import { reloadGate } from "./reloadGate";

const reload = vi.fn();
let gate: ReturnType<typeof reloadGate>;

beforeEach(() => {
	reload.mockClear();
	gate = reloadGate(reload);
});

describe("reloading a page of an old release", () => {
	it("happens at once when the player has not touched it", () => {
		gate.old();
		expect(reload).toHaveBeenCalledOnce();
	});

	it("never happens to a page of the newest release", () => {
		gate.shown();
		gate.hold()();
		expect(reload).not.toHaveBeenCalled();
	});

	it("waits for the next time the page comes into view once it was touched", () => {
		gate.touched();
		gate.old();
		expect(reload).not.toHaveBeenCalled();
		gate.shown();
		expect(reload).toHaveBeenCalledOnce();
	});

	it("waits while something would be lost, even in a new view", () => {
		const release = gate.hold();
		gate.touched();
		gate.old();
		gate.shown();
		expect(reload).not.toHaveBeenCalled();
		release();
		expect(reload).toHaveBeenCalledOnce();
	});

	it("does not happen under the tap that lets it go", () => {
		const release = gate.hold();
		gate.old();
		gate.touched();
		release();
		expect(reload).not.toHaveBeenCalled();
	});
});
