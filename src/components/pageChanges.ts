import type { AnyRouter } from "@tanstack/react-router";
import { closesInto, pageChange } from "./pageChange";

/** For the link of a day or a row: it grows into the puzzle that it opens, and on the way back the puzzle shrinks into it. */
export const opens = (key: string) => ({
	"data-opens": key,
	state: { opens: key },
});

const linkOf = (key = "") =>
	document.querySelector<HTMLElement>(`main [data-opens="${key}"]`);

let running: ViewTransition | null = null;
let growing: HTMLElement | null = null;

/** Only one element of the page has the name: two would stop the animation. */
function grow(link: HTMLElement | null): void {
	growing?.style.removeProperty("view-transition-name");
	growing = link;
	link?.style.setProperty("view-transition-name", "puzzle");
}

function isInSight(element: Element, whole: boolean): boolean {
	const { top, bottom } = element.getBoundingClientRect();
	return whole
		? top >= 0 && bottom <= innerHeight
		: bottom > 0 && top < innerHeight;
}

/** The entry of the history that the player has just gone back or forward to, and whether the browser has shown it with an animation of its own, as Safari does after a swipe. */
let wentTo: { entry: string | undefined; swiped: boolean } | undefined;

/** To be called before there is a router: its own listener can get to the new page right away, and Chromium calls them in the order in which they came. */
export function noticeSwipes(): void {
	if (typeof window === "undefined") return;
	window.addEventListener("popstate", ({ hasUAVisualTransition, state }) => {
		wentTo = { entry: state?.__TSR_key, swiped: hasUAVisualTransition };
	});
}

/**
 * Animates the change of page with the browser's view transitions. The router
 * can start them itself, but keeps them to itself too: nothing could end one
 * when the player goes on, and each that another one replaces would be an error
 * that nobody catches.
 *
 * It starts when the new page is ready to show. Browsers that cannot tell one
 * kind of change from another go on without any.
 */
export function animatePageChanges(router: AnyRouter): void {
	if (
		typeof document === "undefined" ||
		!CSS.supports("selector(:active-view-transition-type(open))")
	)
		return;

	router.startViewTransition = async (commit) => {
		const to = router.latestLocation;
		const { resolvedLocation } = router.state;
		const board = document.querySelector<HTMLElement>("main [data-day]");
		const from = resolvedLocation && {
			...resolvedLocation,
			day: board?.dataset.day,
			puzzle: board?.dataset.puzzle,
		};
		const cameBack = wentTo?.entry === to.state.__TSR_key;
		const still =
			(cameBack && wentTo?.swiped) ||
			matchMedia("(prefers-reduced-motion: reduce)").matches;
		const change = still ? null : pageChange(from, to);
		if (!change) return commit();
		const link = change === "open" ? linkOf(to.state.opens) : null;
		grow(link);
		const transition = document.startViewTransition({
			types: [change === "open" && !link ? "fade" : change],
			update: async () => {
				await commit();
				if (change !== "close" || !from) return;
				// The list is where it opens, or where the player left it, and does not move for this. What they tapped there can have been cut off.
				const target = closesInto(from, to)
					.map(linkOf)
					.find((link) => link && isInSight(link, !cameBack));
				if (target) return grow(target);
				transition.types.delete("close");
				transition.types.add("fade");
			},
		});
		running = transition;
		const over = () => {
			if (running !== transition) return;
			running = null;
			grow(null);
		};
		transition.finished.then(over, over);
		// It never gets ready when the player is faster, or the page is not in sight.
		transition.ready.catch(() => {});
		return transition.updateCallbackDone;
	};

	letThePlayerThrough();
}

const CONTROLS = "a, button";

/** The same control, or a link to the same place that has come where the other was. */
function isSame(a: Element, b: Element): boolean {
	return (
		a === b ||
		(a instanceof HTMLAnchorElement &&
			b instanceof HTMLAnchorElement &&
			a.href === b.href)
	);
}

/**
 * The game does not wait for an animation: the new page is there from the
 * start, under a picture that moves, and the first tap or key takes the picture
 * away. The browser gives a click on the picture to nobody, so what is under it
 * gets it from here, if it is what was pressed.
 */
function letThePlayerThrough(): void {
	const root = document.documentElement;
	let pressed: Element | null | undefined;
	const under = ({ clientX, clientY }: MouseEvent) => {
		running?.skipTransition();
		return document.elementFromPoint(clientX, clientY)?.closest(CONTROLS);
	};
	window.addEventListener(
		"pointerdown",
		(event) => {
			pressed = under(event);
		},
		true,
	);
	window.addEventListener("keydown", () => running?.skipTransition(), true);
	window.addEventListener(
		"click",
		(event) => {
			if (event.target !== root) return;
			const target = under(event);
			if (target && pressed && isSame(target, pressed))
				target.dispatchEvent(new MouseEvent("click", event));
		},
		true,
	);
}
