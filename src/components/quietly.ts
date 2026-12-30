/** For what the game can do without, the sound and the counts: its error stays in the console. */
export function quietly(run: () => void): void {
	try {
		run();
	} catch (error) {
		console.error(error);
	}
}
