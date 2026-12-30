import type { KeyboardEvent } from "react";

/**
 * The props of a button that sometimes cannot be pressed. Not `disabled`: the
 * browser takes the focus away from a disabled button, also from the one that
 * was just pressed, and whoever uses the keyboard is back at the top of the
 * page. This one keeps it. Like a disabled one, it is no stop for `Tab`.
 */
export function pressable(disabled: boolean, onPress?: () => void) {
	return {
		"aria-disabled": disabled || undefined,
		onClick: disabled ? undefined : onPress,
		tabIndex: disabled ? -1 : undefined,
	};
}

/** For `onKeyDown`: held down, `Enter` would press again and again. */
export function pressOnce(event: KeyboardEvent): void {
	if (event.key === "Enter" && event.repeat) event.preventDefault();
}
