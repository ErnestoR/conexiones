import { Link } from "@tanstack/react-router";
import { type Puzzle, type PuzzleType, puzzleType } from "~/data/schema";
import { themeOfDay } from "~/data/themes";
import {
	dayName,
	type Month,
	monthName,
	monthOf,
	nextMonth,
	weeksOf,
} from "~/game/calendar";
import { currentDate, dateOf, isOpen, puzzlesOn } from "~/game/daily";
import { isFinished, type Progress } from "~/game/progress";
import { typeName } from "./difficulty";
import { ProgressMark, RESULT_NAMES, type Result } from "./ProgressMark";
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

const RESULTS: Result[] = ["won", "lost", "playing", "none", "locked"];

interface ResultsCalendarProps {
	puzzles: readonly Puzzle[];
	progressOf: (puzzle: Puzzle) => Progress;
	/** Number of the player's local day. */
	today: number;
	/** The month asked for. One without puzzles shows the current month. */
	month: Month | undefined;
	onMonth: (month: Month) => void;
}

/** One month of results: every puzzle of every day, by its place, and a way into the days that have opened. */
export function ResultsCalendar({
	puzzles,
	progressOf,
	today,
	month: asked,
	onMonth,
}: ResultsCalendarProps) {
	const now = monthOf(dateOf(today));
	const months = puzzles.map(({ date }) => monthOf(date)).sort();
	const first = months[0] ?? now;
	const last = [...months, now].sort().at(-1) as Month;
	const inRange = (month: Month) => month >= first && month <= last;
	// A clock set before the first puzzle opens the calendar where it begins.
	const month = asked && inRange(asked) ? asked : inRange(now) ? now : first;
	const shown = puzzles.filter(({ date }) => monthOf(date) === month);
	const hasHard = shown.some((puzzle) => puzzleType(puzzle) === "hard");
	const daily = currentDate(puzzles, today);

	const step = (by: 1 | -1, name: string, arrow: string) => (
		<button
			aria-label={name}
			className="size-10 rounded-full text-xl hover:bg-stone-200 disabled:cursor-not-allowed disabled:opacity-30 dark:hover:bg-stone-800"
			disabled={!inRange(nextMonth(month, by))}
			onClick={() => onMonth(nextMonth(month, by))}
			type="button"
		>
			<span aria-hidden="true">{arrow}</span>
		</button>
	);

	return (
		<section aria-labelledby="calendar-month" className="mb-8">
			<div className="mb-1 flex items-center justify-between">
				{step(-1, "Mes anterior", "‹")}
				<h2
					aria-live="polite"
					className="font-bold first-letter:uppercase"
					id="calendar-month"
				>
					{monthName(month)}
				</h2>
				{step(1, "Mes siguiente", "›")}
			</div>
			<table
				aria-labelledby="calendar-month"
				className="-mx-0.5 w-[calc(100%+0.25rem)] table-fixed"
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
				<tbody>
					{weeksOf(month).map((week) => (
						<tr key={week.find(Boolean)}>
							{week.map((date, weekday) => (
								<td className="h-16 p-0.5" key={WEEKDAYS[weekday]}>
									{date ? (
										<Day
											date={date}
											day={puzzlesOn(shown, date)}
											isDaily={date === daily}
											isToday={date === dateOf(today)}
											progressOf={progressOf}
											today={today}
										/>
									) : null}
								</td>
							))}
						</tr>
					))}
				</tbody>
			</table>
			<ul
				aria-label="Lo que dice cada marca"
				className="mt-2 flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs text-stone-600 dark:text-stone-400"
			>
				{RESULTS.map((result) => (
					<li className="flex items-center gap-1" key={result}>
						<ProgressMark result={result} />
						{RESULT_NAMES[result]}
					</li>
				))}
			</ul>
			<p className="mt-1 text-center text-xs text-balance text-stone-600 dark:text-stone-400">
				En cada día, arriba: fácil y media; abajo: pictogramas
				{hasHard ? " y difícil" : ""}.
			</p>
		</section>
	);
}

function Day({
	date,
	day,
	isDaily,
	isToday,
	progressOf,
	today,
}: {
	date: string;
	day: readonly Puzzle[];
	/** Its puzzles are the ones on the home page. */
	isDaily: boolean;
	isToday: boolean;
	progressOf: (puzzle: Puzzle) => Progress;
	today: number;
}) {
	const theme = day.find((puzzle) => puzzle.theme)?.theme ?? themeOfDay(date);
	const open = isOpen({ date }, today);
	const resultOf = (puzzle: Puzzle): Result =>
		open ? progressOf(puzzle) : "locked";
	const label = [
		isToday ? `${dayName(date)}, hoy` : dayName(date),
		...(theme ? [themeLabel(theme)] : []),
		...day.map(
			(puzzle) =>
				`${typeName(puzzleType(puzzle))}: ${RESULT_NAMES[resultOf(puzzle)].toLowerCase()}`,
		),
		...(day.length === 0 ? ["Sin rompecabezas"] : []),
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
			<span className="mx-auto grid grid-cols-2 gap-x-1.5 gap-y-1">
				{day.map((puzzle) => (
					<ProgressMark
						className={`size-3.5 ${PLACES[puzzleType(puzzle)]}`}
						key={puzzle.id}
						result={resultOf(puzzle)}
					/>
				))}
			</span>
		</span>
	);
	const box = "block h-full rounded-lg border px-px py-0.5 min-[380px]:px-0.5";
	if (!open || day.length === 0)
		return (
			<span
				className={`${box} ${day.length === 0 ? "border-transparent" : "border-dashed border-stone-300 dark:border-stone-700"}`}
			>
				{face}
				<span className="sr-only">{label}</span>
			</span>
		);

	const { className, style } = themeTint(theme);
	const link = {
		"aria-label": label,
		className: `${box} border-stone-300 dark:border-stone-700 ${className}`,
		style,
	};
	const start = day.find((puzzle) => !isFinished(progressOf(puzzle))) ?? day[0];
	return isDaily ? (
		<Link {...link} to="/">
			{face}
		</Link>
	) : (
		<Link
			{...link}
			params={{ id: String((start as Puzzle).id) }}
			to="/rompecabezas/$id"
		>
			{face}
		</Link>
	);
}
