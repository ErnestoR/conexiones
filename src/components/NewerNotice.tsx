import { useEffect, useState } from "react";
import { isKids, type Puzzle } from "~/data/schema";
import { isFromNewer, loadStats } from "~/game/storage";
import { reloadIfOld } from "~/offline/page";

/**
 * A newer version of the game has saved this puzzle, or the stats, so this page
 * is an old one: it loads itself again, if the newer one is there. Until then,
 * or when it is not, nothing is saved over what that version saved, and the
 * player has to know.
 */
export function NewerNotice({ puzzle }: { puzzle: Puzzle }) {
	const [newer] = useState(
		() => isFromNewer(puzzle.id) || (!isKids(puzzle) && loadStats() === null),
	);
	useEffect(() => {
		if (newer) void reloadIfOld();
	}, [newer]);
	return newer ? (
		<p className="text-sm font-semibold text-balance">
			Hay una versión más nueva del juego. Aquí puedes jugar, pero quizá no se
			guarde.
		</p>
	) : null;
}
