import { expect, it, vi } from "vitest";
import { pressable } from "./pressable";

it("a button that cannot be pressed says so, does nothing and is no stop for Tab, and never drops the focus with `disabled`", () => {
	const press = vi.fn();
	expect(pressable(false, press)).toEqual({ onClick: press });
	expect(pressable(true, press)).toEqual({
		"aria-disabled": true,
		tabIndex: -1,
	});
	expect(pressable(true, press)).not.toHaveProperty("disabled");
});
