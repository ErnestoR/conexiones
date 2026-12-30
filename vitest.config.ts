import { defineConfig } from "vitest/config";

export default defineConfig({
	resolve: { tsconfigPaths: true },
	test: {
		environment: "node",
		// Only what fails, in full, and the totals. On GitHub, failures also show beside the code.
		reporters: process.env.GITHUB_ACTIONS
			? ["minimal", "github-actions"]
			: ["minimal"],
		include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
	},
});
