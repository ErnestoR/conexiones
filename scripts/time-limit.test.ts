import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inTime, TimeLimitError, withTimeLimit } from "./time-limit.ts";

const never = new Promise<never>(() => {});

beforeEach(() => {
	vi.useFakeTimers();
});
afterEach(() => {
	vi.useRealTimers();
});

describe("withTimeLimit", () => {
	it("stops waiting for a test that hangs, at the limit and not before", async () => {
		const stopped = vi.fn();
		const test = withTimeLimit(240_000, never).catch(stopped);
		await vi.advanceTimersByTimeAsync(239_999);
		expect(stopped).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		await test;
		expect(stopped.mock.calls).toEqual([[expect.any(TimeLimitError)]]);
		expect(stopped.mock.calls[0]?.[0].message).toBe(
			"it did not end within 240 s and was stopped",
		);
	});

	it("lets one that ends pass, and leaves no timer behind", async () => {
		await withTimeLimit(1000, Promise.resolve());
		expect(vi.getTimerCount()).toBe(0);
	});

	it("fails with the test's own error, and leaves no timer behind", async () => {
		const error = new Error("a wrong board");
		await expect(withTimeLimit(1000, Promise.reject(error))).rejects.toBe(
			error,
		);
		expect(vi.getTimerCount()).toBe(0);
	});
});

describe("the place where a test hangs", () => {
	/** A test that waits for its browser, and what closes that. As in Playwright, the error has the stack of the call that waited. */
	function hanging() {
		let close = () => {};
		async function frozenJourney() {
			const closed = new Error("the browser has been closed");
			await new Promise((_, reject) => {
				close = () => reject(closed);
			});
		}
		return {
			error: new TimeLimitError(1, frozenJourney()),
			close: () => close(),
		};
	}

	it("comes from what fails when its browser closes", async () => {
		const { error, close } = hanging();
		const place = await error.place(async () => close());
		expect(place).toContain("the browser has been closed");
		expect(place).toContain("frozenJourney");
	});

	it("does not hang on a browser that does not close, nor fail with one that cannot", async () => {
		for (const stop of [() => never, () => Promise.reject(new Error("no"))]) {
			const place = new TimeLimitError(1, never).place(stop, 5000);
			await vi.advanceTimersByTimeAsync(5000);
			expect(await place).toBe("for something that never ends");
		}
	});
});

describe("inTime", () => {
	it("gives what the work gives, or nothing when that is late", async () => {
		expect(await inTime(Promise.resolve(3), 1000)).toBe(3);
		const late = inTime(never, 1000);
		await vi.advanceTimersByTimeAsync(1000);
		expect(await late).toBeUndefined();
	});
});
