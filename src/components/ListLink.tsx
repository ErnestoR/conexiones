import { Link, useHydrated } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { kidsPuzzles, puzzles } from "~/data/puzzles";
import type { PuzzleCard } from "~/data/schema";
import { monthOf, shownMonth } from "~/game/calendar";
import { dayNumber, isOpen } from "~/game/daily";

interface ListLinkProps {
	/** To the days of the kids section, instead of the archive. */
	kids: boolean;
	/** The puzzle on the page. */
	from: Pick<PuzzleCard, "date"> | undefined;
	className: string;
	children: ReactNode;
}

/** To the archive or the kids section's days: on the month of the puzzle that the player comes from, whose day it shrinks into (`pageChanges.ts`). */
export function ListLink({ kids, from, ...rest }: ListLinkProps) {
	const today = dayNumber();
	const month = from && isOpen(from, today) ? monthOf(from.date) : undefined;
	// The list opens on this one by itself. Built pages do not know the day, nor does hydration correct a link.
	const usual = shownMonth(kids ? kidsPuzzles : puzzles, undefined, today);
	const asks = useHydrated() && month !== undefined && month !== usual;
	return (
		<Link
			{...rest}
			search={asks ? { mes: month } : {}}
			to={kids ? "/ninos/dias" : "/archivo"}
		/>
	);
}
