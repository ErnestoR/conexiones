import { typeName } from "~/components/difficulty";
import { isKids, type Puzzle, puzzleType } from "~/data/schema";
import { type GameState, status } from "~/game/engine";
import type { FileRoutesById } from "~/routeTree.gen";

/**
 * What the site counts, and all that it tells about a count. The names are for
 * good: GoatCounter's dashboard knows a count by its name. None of them says
 * who played, which puzzle it was or anything in it.
 */
export interface Count {
	/** The path of a page or the name of an event. */
	name: string;
	/** Under the name on the dashboard. */
	title: string;
	event?: true;
	/** GoatCounter counts a name once a visit, which lasts up to 8 hours. This one it counts every time. */
	everyTime?: true;
	/** GoatCounter's "referrer", where a visitor comes from. This site sends no such thing, so it says how many tips a game took. */
	detail?: string;
}

/** The pages that count, by route. The kids section has none, so nothing it does can be counted: what is not here is not sent. */
const PAGES: Partial<Record<keyof FileRoutesById, Count>> = {
	"/": { name: "/", title: "Hoy" },
	"/archivo": { name: "/archivo", title: "Archivo y calendario" },
	"/rompecabezas/$id": {
		name: "/rompecabezas",
		title: "Un rompecabezas del archivo o de un enlace",
	},
};

export function pageCount(route: string | undefined): Count | undefined {
	return PAGES[route as keyof FileRoutesById];
}

function puzzleCount(
	puzzle: Puzzle,
	what: "started" | "won" | "lost" | "tips",
	title: string,
	detail?: string,
): Count {
	const type = puzzleType(puzzle);
	return {
		name: `${type}-${what}`,
		title: `${typeName(type)}: ${title}`,
		event: true,
		everyTime: true,
		...(detail && { detail }),
	};
}

/** For the first guess on a puzzle. `play` counts once a visit, however many puzzles are played in it: it says how many people play. */
export function startCounts(puzzle: Puzzle): Count[] {
	if (isKids(puzzle)) return [];
	return [
		{ name: "play", title: "Visitas en las que se jugó", event: true },
		puzzleCount(puzzle, "started", "empezados"),
	];
}

/** For a game that has just ended. */
export function finishCounts(game: GameState): Count[] {
	const { puzzle, tips } = game;
	const result = status(game);
	if (isKids(puzzle) || result === "playing") return [];
	return [
		puzzleCount(
			puzzle,
			result,
			result === "won" ? "resueltos" : "fallidos",
			`tips-${tips.length}`,
		),
		...(tips.length > 0
			? [puzzleCount(puzzle, "tips", "terminados con alguna pista")]
			: []),
	];
}

/** The owner's GoatCounter, and its parameters: https://www.goatcounter.com/help/pixel. `ns` is `no_session` in https://www.goatcounter.com/help/js. */
const COUNTER = "https://ernestor.goatcounter.com/count";

export function countUrl(count: Count): string {
	const { name, title, event, everyTime, detail } = count;
	return `${COUNTER}?${new URLSearchParams({
		p: name,
		t: title,
		...(event && { e: "true" }),
		...(everyTime && { ns: "true" }),
		...(detail && { r: detail }),
	})}`;
}
