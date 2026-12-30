import { Link } from "@tanstack/react-router";
import { useLayoutEffect, useRef } from "react";
import { type PuzzleCard, type PuzzleType, puzzleType } from "~/data/schema";
import { themeOfDay } from "~/data/themes";
import {
	hasMonth,
	longDayName,
	type Month,
	monthName,
	monthOf,
	nextMonth,
	weeksOf,
} from "~/game/calendar";
import { currentDate, dateOf, isOpen, puzzlesOn } from "~/game/daily";
import { isFinished, type Progress } from "~/game/progress";
import { useCalendarKeys } from "./calendarKeys";
import { typeName } from "./difficulty";
import {
	KIDS_RESULT_NAMES,
	ProgressMark,
	RESULT_NAMES,
	type Result,
	UNKNOWN_RESULT,
} from "./ProgressMark";
import type { Slide } from "./pageChange";
import { opens } from "./pageChanges";
import { pressable } from "./pressable";
import { ThemeMark } from "./ThemeMark";
import { themeLabel, themeTint } from "./theme";

const WEEKDAYS = [
	"domingo",
	"lunes",
	"martes",
	"miércoles",
	"jueves",
	"viernes",
	"sábado",
];

/** Each type has its own place in a day, so its results line up down the month. Hard puzzles are rare: theirs is the last. */
const PLACES: Record<PuzzleType, string> = {
	easy: "col-start-1 row-start-1",
	medium: "col-start-2 row-start-1",
	pictogram: "col-start-1 row-start-2",
	hard: "col-start-2 row-start-2",
};

/** Its marks and margins do not grow with the letters beyond the room that a phone has for a day. */
const CELL = "h-16 p-[2px]";

const RESULTS: Result[] = ["won", "lost", "playing", "none", "locked"];

interface ResultsCalendarProps {
	puzzles: readonly PuzzleCard[];
	/** Undefined while it is not known. */
	progressOf: (puzzle: PuzzleCard) => Progress | undefined;
	/** Number of the player's local day. */
	today: number;
	/** The month it shows (`shownMonth`). */
	month: Month;
	/** With the side that the other month comes from, for the state of its entry in the history. */
	onMonth: (month: Month, slide: Slide) => void;
	/** The calendar of the kids section: one puzzle a day, with a larger mark, and links that stay in the section. */
	kids?: boolean;
	/** What each mark and each place in a day means, under the month. */
	legend?: boolean;
}

/** One month of results: every puzzle of every day, by its place, and a way into the days that have opened. */
export function ResultsCalendar({
	puzzles,
	progressOf,
	today,
	month,
	onMonth,
	kids = false,
	legend = true,
}: ResultsCalendarProps) {
	const names = kids ? KIDS_RESULT_NAMES : RESULT_NAMES;
	/** The archive goes on to the current month, also when it has no puzzle yet; the kids calendar does not. */
	const now = kids ? undefined : monthOf(dateOf(today));
	const dates = puzzles.map(({ date }) => date);
	const shown = puzzles.filter(({ date }) => monthOf(date) === month);
	const hasHard = shown.some((puzzle) => puzzleType(puzzle) === "hard");
	const daily = currentDate(puzzles, today);
	const has = (other: Month) => hasMonth(dates, other, now);
	/** The month asked for last. It can still be on its way when a button is pressed again. */
	const asked = useRef(month);
	useLayoutEffect(() => {
		asked.current = month;
	}, [month]);
	const goTo = (other: Month) => {
		const slide = other > asked.current ? "later" : "earlier";
		asked.current = other;
		onMonth(other, slide);
	};
	const { entry, ...keys } = useCalendarKeys({
		month,
		today: dateOf(today),
		open: shown.filter((puzzle) => isOpen(puzzle, today)).map((p) => p.date),
		has,
		onMonth: goTo,
	});

	const step = (by: 1 | -1, name: string, arrow: string) => (
		<button
			{...pressable(!has(nextMonth(month, by)), () => {
				const other = nextMonth(asked.current, by);
				if (has(other)) goTo(other);
			})}
			aria-label={name}
			className="size-10 rounded-full text-xl hover:bg-stone-200 aria-disabled:cursor-not-allowed aria-disabled:text-stone-900/30 aria-disabled:hover:bg-stone-200/30 dark:hover:bg-stone-800 dark:aria-disabled:text-stone-100/30 dark:aria-disabled:hover:bg-stone-800/30"
			type="button"
		>
			<span aria-hidden="true">{arrow}</span>
		</button>
	);

	return (
		<section aria-labelledby="calendar-month" className="mb-8" {...keys}>
			<div className="mb-1 flex items-center">
				{step(-1, "Mes anterior", "‹")}
				<h2
					aria-live="polite"
					className="page-slides:[view-transition-name:mark] flex-1 text-center font-bold first-letter:uppercase"
					id="calendar-month"
				>
					{monthName(month)}
				</h2>
				{step(1, "Mes siguiente", "›")}
			</div>
			<table
				aria-labelledby="calendar-month"
				className="-mx-0.5 w-[calc(100%+0.25rem)] table-fixed border-separate border-spacing-0"
				// biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: a calendar that goes by the arrows is a table with this role, says WAI-ARIA
				role="grid"
			>
				<thead>
					<tr>
						{WEEKDAYS.map((name) => (
							<th
								className="pb-1 text-xs font-semibold text-stone-600 dark:text-stone-400"
								key={name}
								scope="col"
							>
								<span aria-hidden="true">{name.charAt(0).toUpperCase()}</span>
								<span className="sr-only">{name}</span>
							</th>
						))}
					</tr>
				</thead>
				<tbody className="page-slides:[view-transition-name:board]">
					{weeksOf(month).map((week) => (
						<tr key={week.find(Boolean)}>
							{week.map((date, weekday) =>
								date ? (
									<Day
										date={date}
										day={puzzlesOn(shown, date)}
										isDaily={date === daily}
										isEntry={date === entry}
										isToday={date === dateOf(today)}
										key={date}
										kids={kids}
										progressOf={progressOf}
										today={today}
									/>
								) : (
									<td className={CELL} key={WEEKDAYS[weekday]} />
								),
							)}
						</tr>
					))}
				</tbody>
			</table>
			{legend ? (
				<div className="page-slides:[view-transition-name:legend] mt-2 text-center text-xs text-stone-600 dark:text-stone-400">
					<ul
						aria-label="Lo que dice cada marca"
						className="flex flex-wrap justify-center gap-x-3 gap-y-1"
					>
						{RESULTS.map((result) => (
							<li className="flex items-center gap-1" key={result}>
								<ProgressMark result={result} />
								{names[result]}
							</li>
						))}
					</ul>
					{kids ? null : (
						<p className="mt-1 text-balance">
							En cada día, arriba: fácil y media; abajo: pictogramas
							{hasHard ? " y difícil" : ""}.
						</p>
					)}
				</div>
			) : null}
		</section>
	);
}

/** A square of the month. Every day can have the keyboard's focus, and says why it leads nowhere when it does not. */
function Day({
	date,
	day,
	isDaily,
	isEntry,
	isToday,
	kids,
	progressOf,
	today,
}: {
	date: string;
	day: readonly PuzzleCard[];
	/** Its puzzles are the ones on the home page. */
	isDaily: boolean;
	/** The one stop of `Tab` among the days. */
	isEntry: boolean;
	isToday: boolean;
	kids: boolean;
	progressOf: (puzzle: PuzzleCard) => Progress | undefined;
	today: number;
}) {
	const theme = day.find((puzzle) => puzzle.theme)?.theme ?? themeOfDay(date);
	const open = isOpen({ date }, today);
	const resultOf = (puzzle: PuzzleCard): Result | undefined =>
		open ? progressOf(puzzle) : "locked";
	const names = kids ? KIDS_RESULT_NAMES : RESULT_NAMES;
	const nameOf = (puzzle: PuzzleCard) => {
		const result = resultOf(puzzle);
		return result ? names[result] : UNKNOWN_RESULT;
	};
	const types = day.map((puzzle) => typeName(puzzleType(puzzle)));
	const results = day.map((puzzle, i) =>
		kids ? nameOf(puzzle) : `${types[i]}: ${nameOf(puzzle).toLowerCase()}`,
	);
	const locked = `${names.locked} hasta ese día${kids ? "" : `: ${types.join(", ").toLowerCase()}`}`;
	const label = [
		isToday ? `${longDayName(date)}, hoy` : longDayName(date),
		...(theme ? [themeLabel(theme)] : []),
		...(day.length === 0 ? ["Sin rompecabezas"] : open ? results : [locked]),
	].join(". ");

	const face = (
		<span aria-hidden="true" className="flex h-full flex-col gap-1">
			<span className="flex h-[18px] items-center justify-between">
				<span
					className={`rounded-full px-0.5 text-xs leading-4 tabular-nums min-[380px]:px-1 ${isToday ? "bg-amber-300 font-bold text-stone-900" : day.length === 0 ? "text-stone-500 dark:text-stone-400" : "font-semibold"}`}
				>
					{Number(date.slice(8))}
				</span>
				{theme ? <ThemeMark small theme={theme} /> : null}
			</span>
			<span
				className={`mx-auto grid gap-x-[min(--spacing(1.5),1.875vw)] gap-y-1 ${kids ? "" : "grid-cols-2"}`}
			>
				{day.map((puzzle) => (
					<ProgressMark
						className={
							kids
								? "size-[min(--spacing(7),8.75vw)]"
								: `size-[min(--spacing(3.5),4.375vw)] ${PLACES[puzzleType(puzzle)]}`
						}
						key={puzzle.id}
						result={resultOf(puzzle)}
					/>
				))}
			</span>
		</span>
	);
	const square = {
		"aria-label": label,
		"data-date": date,
		tabIndex: isEntry ? 0 : -1,
	};
	const box =
		"block h-full rounded-lg border px-px py-0.5 min-[380px]:px-[2px]";
	// Nothing to open: the focus is on the square itself, not on something in it. The keys make another square of it at midnight, which gets the focus back.
	if (!open || day.length === 0)
		return (
			<td
				{...square}
				aria-disabled="true"
				className={`relative ${CELL}`}
				key="closed"
			>
				<span
					className={`${box} ${day.length === 0 ? "border-transparent" : "border-dashed border-stone-300 dark:border-stone-700"}`}
				>
					{face}
				</span>
			</td>
		);

	const { className, style } = themeTint(theme);
	const link = {
		...square,
		...opens(date),
		className: `relative ${box} border-stone-300 dark:border-stone-700 ${className}`,
		style,
	};
	const start =
		day.find((puzzle) => !isFinished(progressOf(puzzle) ?? "none")) ?? day[0];
	return (
		<td className={CELL} key="open">
			{isDaily ? (
				<Link {...link} to={kids ? "/ninos" : "/"}>
					{face}
				</Link>
			) : (
				<Link
					{...link}
					params={{ id: String((start as PuzzleCard).id) }}
					to={kids ? "/ninos/$id" : "/rompecabezas/$id"}
				>
					{face}
				</Link>
			)}
		</td>
	);
}
