import { createRouter } from "@tanstack/react-router";
import { ErrorPage } from "./components/ErrorPage";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
	return createRouter({
		routeTree,
		scrollRestoration: true,
		defaultErrorComponent: ErrorPage,
		defaultPreload: "intent",
	});
}
