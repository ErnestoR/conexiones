import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { afterDoubleTap } from "./doubleTap";
import { TIP_GUARD_MS } from "./motion";

describe("afterDoubleTap", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it("runs once, when the time is over", () => {
		const then = vi.fn();
		afterDoubleTap(then);
		vi.advanceTimersByTime(TIP_GUARD_MS - 1);
		expect(then).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(then).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(10 * TIP_GUARD_MS);
		expect(then).toHaveBeenCalledTimes(1);
	});

	it("does not take a late tick for all the time that a frozen page lost", () => {
		const then = vi.fn();
		afterDoubleTap(then);
		vi.setSystemTime(Date.now() + 10 * TIP_GUARD_MS);
		vi.advanceTimersToNextTimer();
		expect(then).not.toHaveBeenCalled();
	});

	it("can be called off", () => {
		const then = vi.fn();
		afterDoubleTap(then)();
		vi.advanceTimersByTime(TIP_GUARD_MS);
		expect(then).not.toHaveBeenCalled();
	});
});
