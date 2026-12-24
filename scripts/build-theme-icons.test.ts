import { describe, expect, it } from "vitest";
import committed from "../src/data/theme-icons.json" with { type: "json" };
import { themeIcons } from "./build-theme-icons";

describe("theme icons", () => {
	it("are the installed Noto Emoji's outlines (`pnpm build:theme-icons` rewrites them)", () => {
		expect(committed).toEqual(themeIcons());
	});
});
