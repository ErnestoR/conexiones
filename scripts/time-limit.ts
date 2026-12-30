/** What did not end in time. Its own stack says nothing: a timer made it. */
export class TimeLimitError extends Error {
	override name = "TimeLimitError";
	private work: Promise<unknown>;

	constructor(ms: number, work: Promise<unknown>) {
		super(`it did not end within ${ms / 1000} s and was stopped`);
		this.work = work;
	}

	/**
	 * Where it was waiting. Nothing can ask a promise that, but when `stop` takes
	 * away what it works with, what it waits for fails, and that error knows.
	 */
	async place(stop: () => Promise<unknown>, ms = 5000): Promise<string> {
		const failure = this.work.then(
			() => "it ended after all, too late",
			(error) => (error instanceof Error ? error.stack : String(error)),
		);
		stop().catch(() => {});
		return (await inTime(failure, ms)) ?? "for something that never ends";
	}
}

/** What `work` gives, or `undefined` if that takes longer than `ms`. */
export async function inTime<T>(
	work: Promise<T>,
	ms: number,
): Promise<T | undefined> {
	let timer: NodeJS.Timeout | undefined;
	const limit = new Promise<undefined>((resolve) => {
		timer = setTimeout(resolve, ms, undefined);
	});
	try {
		return await Promise.race([work, limit]);
	} finally {
		clearTimeout(timer);
	}
}

/** Waits for `work`, and fails with a `TimeLimitError` when it takes longer than `ms`. */
export async function withTimeLimit(
	ms: number,
	work: Promise<unknown>,
): Promise<void> {
	const ended = await inTime(
		work.then(() => true),
		ms,
	);
	if (!ended) throw new TimeLimitError(ms, work);
}
