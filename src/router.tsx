import { createRouter } from "@tanstack/react-router";
import { animatePageChanges, noticeSwipes } from "./components/pageChanges";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
	noticeSwipes();
	const router = createRouter({
		routeTree,
		scrollRestoration: true,
		defaultPreload: "intent",
	});
	animatePageChanges(router);
	return router;
}
