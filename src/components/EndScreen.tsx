import { Link } from "@tanstack/react-router";
import { useLayoutEffect, useRef } from "react";
import {
	DIFFICULTY_NAMES,
	type Difficulty,
	type Group,
	isKids,
	type Puzzle,
	puzzleType,
} from "~/data/schema";
import { dayName } from "~/game/calendar";
import type { Stats } from "~/game/storage";
import { tipsUsed } from "~/game/tips";
import { DifficultyIndicator } from "./DifficultyIndicator";
import { typeName } from "./difficulty";
import { DIFFICULTY_CLASSES } from "./levels";
import { openModal } from "./openModal";
import { PuzzleLink } from "./PuzzleLink";
import { SoundSwitch } from "./SoundSwitch";
import { ThemeMark } from "./ThemeMark";
import { Toast } from "./Toast";

interface EndScreenProps {
	won: boolean;
	mistakes: number;
	/** Tips used in the game. */
	tips: number;
	puzzle: Pick<
		Puzzle,
		"id" | "audience" | "date" | "difficulty" | "tiles" | "theme"
	>;
	rows: readonly (readonly Difficulty[])[];
	/** All four groups, easiest first, with their explanations. */
	groups: readonly Group[];
	/** Glyph names of a pictogram puzzle, listed next to each glyph so players learn them; null on a text puzzle. */
	labels: Readonly<Record<string, string>> | null;
	/** Null until they are read, and on a kids puzzle, which has none. */
	stats: Stats | null;
	/** The first of the day's puzzles left to finish. */
	next: Puzzle | undefined;
	home: boolean;
	/** What came of sharing. */
	toast: string | null;
	onShare: () => void;
	/** `Ver tablero`, `Escape` or, on Android, the back button. Takes the dialog off the page. */
	onClose: () => void;
}

function title(won: boolean, mistakes: number): string {
	if (!won) return "La próxima vez será";
	if (mistakes === 0) return "¡Perfecto!";
	if (mistakes === 1) return "¡Excelente!";
	if (mistakes === 2) return "¡Muy bien!";
	return "¡Uf, por poco!";
}

/**
 * One row of flat squares per guess, in the solved bars' colors. The emoji
 * version of this grid exists only in the shared text, where plain text is all
 * there is.
 */
function ResultGrid({ rows }: { rows: EndScreenProps["rows"] }) {
	return (
		<ol
			aria-label="Intentos"
			className="mx-auto mt-4 flex w-fit flex-col gap-1.5"
		>
			{rows.map((row, i) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: guesses are positional and never reorder
				<li className="flex gap-1.5" key={i}>
					<span className="sr-only">
						{`Intento ${i + 1}: ${row.map((d) => DIFFICULTY_NAMES[d]).join(", ")}`}
					</span>
					{row.map((difficulty, j) => (
						<span
							aria-hidden="true"
							className={`size-8 rounded-md ${DIFFICULTY_CLASSES[difficulty]}`}
							// biome-ignore lint/suspicious/noArrayIndexKey: squares are positional and never reorder
							key={j}
						/>
					))}
				</li>
			))}
		</ol>
	);
}

const outline =
	"flex-1 rounded-full border border-stone-900 px-4 py-2.5 font-semibold text-sm hover:bg-stone-200 dark:border-stone-100 dark:hover:bg-stone-800";

export function EndScreen({
	won,
	mistakes,
	tips,
	puzzle,
	rows,
	groups,
	labels,
	stats,
	next,
	home,
	toast,
	onShare,
	onClose,
}: EndScreenProps) {
	const kids = isKids(puzzle);
	const dialog = useRef<HTMLDialogElement>(null);
	const heading = useRef<HTMLHeadingElement>(null);
	useLayoutEffect(() => {
		if (dialog.current?.open) return;
		openModal(dialog.current);
		// Its title, so that it is read from the start and a short phone does not scroll down to a button.
		heading.current?.focus({ preventScroll: true });
	}, []);
	return (
		// The dialog is the shade over the whole page, so that the toast is in it too: what is outside a modal dialog is not read out.
		<dialog
			aria-labelledby="end-title"
			className="safe-p-4 page-changes:[view-transition-name:end-screen] page-changes:[view-transition-class:dialog] m-0 h-full max-h-none w-full max-w-none items-end justify-center bg-black/50 text-stone-900 backdrop:bg-transparent open:flex sm:items-center dark:text-stone-100"
			onClose={onClose}
			ref={dialog}
		>
			<div className="animate-pop relative max-h-[min(92dvh,100%)] w-full max-w-sm overflow-y-auto overscroll-contain rounded-2xl bg-stone-50 p-6 text-center shadow-xl motion-reduce:animate-none dark:bg-stone-900">
				<SoundSwitch className="absolute top-2 right-2" />
				{/* The padding keeps a long title clear of the switch. */}
				<h2
					className="px-6 text-2xl font-black text-balance"
					id="end-title"
					ref={heading}
					tabIndex={-1}
				>
					{title(won, mistakes)}
				</h2>
				<p className="mt-1 flex flex-wrap items-center justify-center gap-x-2 text-stone-600 dark:text-stone-400">
					{kids ? (
						<span>
							<span className="whitespace-nowrap">Conexiones para niños ·</span>{" "}
							<span className="whitespace-nowrap">{dayName(puzzle.date)}</span>
						</span>
					) : (
						<>
							Conexiones #{puzzle.id}
							<DifficultyIndicator
								showLabel
								tier={puzzle.difficulty}
								tiles={puzzle.tiles}
							/>
						</>
					)}
					{puzzle.theme ? <ThemeMark showLabel theme={puzzle.theme} /> : null}
				</p>
				<ResultGrid rows={rows} />
				{tips > 0 ? (
					<p className="mt-3 text-sm text-stone-600 dark:text-stone-400">
						{tipsUsed(tips)}
					</p>
				) : null}

				{stats ? (
					<dl className="mt-5 grid grid-cols-4 gap-2 text-center">
						{[
							["Jugados", stats.played],
							["Ganados", stats.won],
							["Racha", stats.currentStreak],
							["Mejor racha", stats.maxStreak],
						].map(([label, value]) => (
							<div key={label}>
								<dt className="text-xs text-stone-600 dark:text-stone-400">
									{label}
								</dt>
								<dd className="text-xl font-bold">{value}</dd>
							</div>
						))}
					</dl>
				) : null}

				<div className="mt-6 flex flex-col gap-2">
					<button
						className="rounded-full bg-stone-900 px-4 py-3 font-semibold text-stone-50 hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
						onClick={onShare}
						type="button"
					>
						Compartir
					</button>
					{next ? (
						<PuzzleLink className={outline} from={puzzle} home={home} to={next}>
							Siguiente: {typeName(puzzleType(next))}
						</PuzzleLink>
					) : null}
					<div className="flex gap-2">
						<button
							className={outline}
							// At once: the browser tells of a closed dialog a moment later, when the player can be on another button.
							onClick={onClose}
							type="button"
						>
							Ver tablero
						</button>
						{kids ? (
							<Link className={outline} to="/ninos/dias">
								Otros días
							</Link>
						) : (
							<Link className={outline} to="/archivo">
								Archivo
							</Link>
						)}
					</div>
				</div>

				<ul
					aria-label="Explicación de los grupos"
					className="mt-6 space-y-2 text-left"
				>
					{groups.map((group) => (
						<li
							className={`rounded-lg px-3 py-2 ${DIFFICULTY_CLASSES[group.difficulty]}`}
							key={group.category}
						>
							<p className="sr-only">
								Grupo {DIFFICULTY_NAMES[group.difficulty]}
							</p>
							<p className="text-sm font-bold uppercase">{group.category}</p>
							{labels ? (
								<ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
									{group.words.map((word) => (
										<li className="flex items-center gap-1" key={word}>
											<span
												aria-hidden="true"
												className="font-emoji font-synthesis-none text-xl leading-none"
											>
												{word}
											</span>
											<span className="uppercase">{labels[word] ?? word}</span>
										</li>
									))}
								</ul>
							) : (
								<p className="text-xs uppercase">{group.words.join(", ")}</p>
							)}
							<p className="mt-1 text-sm">{group.explanation}</p>
						</li>
					))}
				</ul>
			</div>
			<Toast live message={toast} />
		</dialog>
	);
}
