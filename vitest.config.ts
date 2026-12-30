import { defineConfig } from "vitest/config";
import { puzzleFiles } from "./scripts/puzzle-plugin.ts";

export default defineConfig({
	resolve: { tsconfigPaths: true },
	// The tests read the puzzles as the app does.
	plugins: [puzzleFiles()],
	test: {
		environment: "node",
		include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
	},
});
