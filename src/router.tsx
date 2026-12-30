import { createRouter } from "@tanstack/react-router";
import { ErrorPage } from "./components/ErrorPage";
import { animatePageChanges, noticeSwipes } from "./components/pageChanges";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
	noticeSwipes();
	const router = createRouter({
		routeTree,
		scrollRestoration: true,
		defaultErrorComponent: ErrorPage,
		defaultPreload: "intent",
	});
	animatePageChanges(router);
	return router;
}
