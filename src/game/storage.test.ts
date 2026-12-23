import { describe, expect, it } from "vitest";
import { EMPTY_STATS, recordResult } from "./storage";

describe("recordResult", () => {
	it("counts games and builds a streak from consecutive daily wins", () => {
		let stats = recordResult(EMPTY_STATS, { won: true, dailyDay: 10 });
		expect(stats).toMatchObject({
			played: 1,
			won: 1,
			currentStreak: 1,
			maxStreak: 1,
			lastWonDay: 10,
		});
		stats = recordResult(stats, { won: true, dailyDay: 11 });
		expect(stats).toMatchObject({
			played: 2,
			won: 2,
			currentStreak: 2,
			maxStreak: 2,
			lastWonDay: 11,
		});
		stats = recordResult(stats, { won: true, dailyDay: 13 });
		expect(stats).toMatchObject({
			played: 3,
			won: 3,
			currentStreak: 1,
			maxStreak: 2,
			lastWonDay: 13,
		});
	});

	it("resets the streak on a daily loss and ignores archive games for streaks", () => {
		let stats = recordResult(EMPTY_STATS, { won: true, dailyDay: 5 });
		stats = recordResult(stats, { won: false, dailyDay: 6 });
		expect(stats).toMatchObject({
			played: 2,
			won: 1,
			currentStreak: 0,
			maxStreak: 1,
			lastWonDay: 5,
		});
		stats = recordResult(stats, { won: true, dailyDay: null });
		expect(stats).toMatchObject({
			played: 3,
			won: 2,
			currentStreak: 0,
			lastWonDay: 5,
		});
		stats = recordResult(stats, { won: false, dailyDay: null });
		expect(stats).toMatchObject({ played: 4, won: 2, currentStreak: 0 });
	});

	it("does not double count a win recorded twice for the same day", () => {
		const once = recordResult(EMPTY_STATS, { won: true, dailyDay: 3 });
		const twice = recordResult(once, { won: true, dailyDay: 3 });
		expect(twice.currentStreak).toBe(1);
		expect(twice.lastWonDay).toBe(3);
	});
});
