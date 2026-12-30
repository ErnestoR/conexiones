import { eraseProgress, loadResets } from "~/game/storage";
import { setting } from "./setting";

const resets = setting(loadResets, eraseProgress);

/** Changes when the player erases their progress, here or in another tab: whoever shows what is saved has to read it again. */
export const useResets = resets.use;

export function resetProgress(): void {
	// This tab may not know of another one's yet, and without storage only this tab counts.
	resets.set(Math.max(resets.get(), loadResets()) + 1);
}
