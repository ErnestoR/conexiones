import { useSyncExternalStore } from "react";
import { setting } from "./setting";

/** What the menu has open: its items, or the question before the progress is erased. The page has one, and it is never saved. */
const open = setting<"menu" | "erase" | null>(
	() => null,
	() => {},
);

export const setMenu = open.set;

/** Null in the built page, where nothing is open. */
export const useMenu = () =>
	useSyncExternalStore(open.subscribe, open.get, () => null);
