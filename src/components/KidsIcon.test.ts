import { expect, it } from "vitest";
import { glyphOutline } from "../../scripts/noto-emoji";
import { KIDS_ICON_PATH } from "./KidsIcon";

it("is the installed Noto Emoji's 🧒 at the tiles' weight", () => {
	expect(glyphOutline("🧒").path).toBe(KIDS_ICON_PATH);
});
