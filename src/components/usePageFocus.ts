import { useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";

const linksOf = (main: Element | null): (Element | null)[] => [
	...(main?.querySelectorAll("a") ?? []),
];

/**
 * Going from page to page loads no document, so the browser neither says that
 * another page is open nor puts the focus anywhere: a link of the old page takes
 * it along. It goes to the new page's heading or, on the way back, to the link
 * that the player had followed. A link in the top bar stays, and keeps it.
 *
 * Returns the title of the page that such a link opened, to be read out.
 */
export function usePageFocus(): string {
	const router = useRouter();
	const [opened, setOpened] = useState("");
	useEffect(() => {
		/** By entry of the history: which of its links was followed. */
		const followed = new Map<string | undefined, number>();
		const stops = [
			router.subscribe("onBeforeNavigate", ({ fromLocation }) => {
				const at = linksOf(document.querySelector("main")).indexOf(
					document.activeElement,
				);
				if (at !== -1) followed.set(fromLocation?.state.__TSR_key, at);
			}),
			router.subscribe(
				"onRendered",
				({ fromLocation, toLocation, pathChanged }) => {
					if (!fromLocation || !pathChanged) return;
					if (document.activeElement?.closest("header"))
						setOpened(document.title);
					if (document.activeElement !== document.body) return;
					const main = document.querySelector("main");
					const at = followed.get(toLocation.state.__TSR_key) ?? -1;
					const link = main?.querySelectorAll("a")[at];
					const heading = main?.querySelector("h1");
					if (heading) heading.tabIndex = -1;
					(link ?? heading)?.focus({ preventScroll: true });
				},
			),
		];
		return () => {
			for (const stop of stops) stop();
		};
	}, [router]);
	return opened;
}
