import { globSync, readFileSync } from "node:fs";
import { basename } from "node:path";
import { expect, it } from "vitest";

const parts = globSync("scripts/smoke/*.ts").filter(
	(file) => !file.endsWith(".test.ts"),
);

// The compiler finds a journey that is in no list, but not a file that nothing imports.
it.each(parts)("%s is a part of `pnpm smoke`", (file) => {
	expect(readFileSync("scripts/smoke.ts", "utf8")).toContain(
		`from "./smoke/${basename(file)}"`,
	);
});
