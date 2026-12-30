import {
	type ReactNode,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { flushSync } from "react-dom";
import { kidsPuzzles, puzzles } from "~/data/puzzles";
import {
	type Group,
	isKids,
	type Puzzle,
	pictogramLabels,
} from "~/data/schema";
import { dayNumber, streakDay } from "~/game/daily";
import {
	board,
	clearSelection,
	createGame,
	type GameState,
	GROUP_SIZE,
	guessDifficulties,
	mistakesLeft,
	mistakesMade,
	raiseToTopRow,
	restoreGame,
	savedGameFits,
	shuffleBoard,
	solvedGroups,
	status,
	submitGuess,
	toggleWord,
	unsolvedGroups,
} from "~/game/engine";
import { takeFirstVisit } from "~/game/firstVisit";
import { isFinished, progressIn, progressOf } from "~/game/progress";
import { share, shareText } from "~/game/share";
import {
	isFromNewer,
	loadGame,
	loadStats,
	openProgress,
	recordResult,
	type SavedGame,
	type Stats,
} from "~/game/storage";
import { askTip, shownTips, tipsLeft } from "~/game/tips";
import { countFinish, countStart } from "~/metrics/page";
import { holdReload, keepProgress } from "~/offline/page";
import { guessHeard } from "./announcements";
import { Board } from "./Board";
import { useBoardKeys } from "./boardKeys";
import { Confetti } from "./Confetti";
import { Controls } from "./Controls";
import { DaySwitch } from "./DaySwitch";
import { DifficultyIndicator } from "./DifficultyIndicator";
import { afterDoubleTap } from "./doubleTap";
import { EndScreen } from "./EndScreen";
import { entryName } from "./entryName";
import { Mistakes } from "./Mistakes";
import { useMenu } from "./menuState";
import {
	BOUNCE_TOTAL_MS,
	LOSS_END_SCREEN_MS,
	MOTION,
	TOAST_MS,
} from "./motion";
import { NewerNotice } from "./NewerNotice";
import { OverPage, Part } from "./Part";
import { PlayIcon } from "./PlayIcon";
import { useResets } from "./reset";
import { isSoundOn, playWinSound, readyWinSound, stopWinSound } from "./sound";
import { ThemeMark } from "./ThemeMark";
import { TipList } from "./TipList";
import { Toast } from "./Toast";
import { Tutorial } from "./Tutorial";
import { useReducedMotion } from "./useReducedMotion";
import { playsWinSound } from "./winSound";

interface GameProps {
	puzzle: Puzzle;
	/** All the puzzles of its day, in order: what the player can go on with. A kids puzzle leads to no other. */
	day: readonly Puzzle[];
	/** Its number follows, but for a kids puzzle, which goes by its day. */
	heading: string;
	/** Under the heading, when there is something to say about the day. */
	note?: ReactNode;
	/** On the home page, which keeps showing the daily puzzles when the player goes to another of them. */
	home?: boolean;
	/** The day the page says it is, which can be over: a win after midnight still belongs to it. */
	today?: number;
}

/**
 * A group on its way into a bar. `words` is the whole visible board with the
 * group's four words first: while moving, all of them are tiles; while merging,
 * the first four are ghosts fading into the bar and the rest stay tiles.
 */
interface Collapse {
	group: Group;
	words: readonly string[];
	phase: "move" | "merge";
	/** Solved groups travel as selected tiles; groups revealed after a loss do not. */
	kind: "solve" | "reveal";
}

/** `first`: by itself, for somebody who has not played yet. `byHand`: with a key or a screen reader, so it waits for more of them. */
interface Opened {
	first: boolean;
	byHand: boolean;
}

/** What is saved of a puzzle now: another tab can have played it since this page opened it. Another puzzle's save is ignored whole, `recorded` included: this game still has to count. */
function savedNow(puzzle: Puzzle): SavedGame | null {
	const saved = loadGame(puzzle.id);
	return saved && savedGameFits(puzzle, saved) ? saved : null;
}

/** The puzzle as it was left. When the player erases their progress, here or in another tab, it starts again from nothing. */
export function Game(props: GameProps) {
	return <OpenGame key={useResets()} {...props} />;
}

function OpenGame({
	puzzle,
	day,
	heading,
	note,
	home = false,
	today,
}: GameProps) {
	// Only the browser draws a game, so what is saved is there from the first frame: no tile moves to its place while the page opens.
	const [start] = useState(() => {
		const saved = savedNow(puzzle);
		const state = saved ? restoreGame(puzzle, saved) : createGame(puzzle);
		const over = status(state) !== "playing";
		return { state, over, recorded: saved?.recorded ?? false };
	});
	const [state, setState] = useState<GameState>(start.state);
	const [toast, setToast] = useState<string | null>(null);
	/** What a screen reader has heard last. The number makes it hear the same words twice. */
	const [said, setSaid] = useState({ times: 0, text: "" });
	const [shaking, setShaking] = useState<readonly string[]>([]);
	const [bouncing, setBouncing] = useState<readonly string[]>([]);
	const [collapse, setCollapse] = useState<Collapse | null>(null);
	/** Input is locked from `Enviar` until the result has played out. */
	const [busy, setBusy] = useState(false);
	const [revealed, setRevealed] = useState<Group[]>(() =>
		start.over ? unsolvedGroups(start.state) : [],
	);
	/** Display order of the tiles left after a loss, once the reveal reorders them. */
	const [revealOrder, setRevealOrder] = useState<readonly string[] | null>(
		null,
	);
	const [celebrating, setCelebrating] = useState(false);
	const [showEnd, setShowEnd] = useState(start.over);
	/** After a loss, with every group in its bar: the end screen opens by itself unless the player does something else first. */
	const [endPending, setEndPending] = useState(false);
	/** The end screen waits for the menu and its question: it would cover them and take the keyboard from them. */
	const menuOpen = useMenu() !== null;
	const reduced = useReducedMotion();
	const labels = pictogramLabels(puzzle);
	const kids = isKids(puzzle);
	const [stats, setStats] = useState<Stats | null>(() =>
		kids ? null : loadStats(),
	);
	const recorded = useRef(start.recorded);
	const [progress] = useState(openProgress);
	/** The day's other puzzles as they were left: none changes while this one is open. */
	const [saved] = useState(
		() => new Map(day.map((p) => [p.id, progressOf(p)] as const)),
	);
	const [streak] = useState(() =>
		streakDay(puzzles, puzzle, today ?? dayNumber()),
	);
	const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
	const tipPanel = useRef<HTMLDivElement>(null);
	const title = useRef<HTMLHeadingElement>(null);
	const helpButton = useRef<HTMLButtonElement>(null);
	const endButton = useRef<HTMLButtonElement>(null);
	const boardKeys = useBoardKeys(status(state) === "playing");
	/** How the tutorial was opened, while it is open. */
	const [tutorial, setTutorial] = useState<Opened | null>(null);
	const tutorialOpen = useRef(false);
	/** Whether another tap would be the second one of a double tap on `Pista`. */
	const tipJustGiven = useRef(false);

	/** Runs `fn` after `ms`, or right away when there is nothing to wait for. */
	const later = useCallback((fn: () => void, ms: number) => {
		if (ms <= 0) fn();
		else timers.current.push(setTimeout(fn, ms));
	}, []);

	const say = (text: string) =>
		setSaid(({ times }) => ({ times: times + 1, text }));

	const showToast = useCallback(
		(message: string) => {
			setToast(message);
			later(
				() => setToast((current) => (current === message ? null : current)),
				TOAST_MS,
			);
		},
		[later],
	);

	// Before the first paint, so that a new player never sees the board without it.
	useLayoutEffect(() => {
		if (
			takeFirstVisit(kids ? "kids" : "ordinary", kids ? kidsPuzzles : puzzles)
		)
			setTutorial({ first: true, byHand: false });
	}, [kids]);
	useEffect(() => {
		tutorialOpen.current = tutorial !== null;
	}, [tutorial]);

	const closeTutorial = () => {
		setTutorial(null);
		// To the button that opened it, which Safari does not do by itself: a click does not focus a button there. Without one, the page starts at its puzzle. An end screen that was waiting for this opens now, and takes the focus from both.
		const back = tutorial?.first ? title : helpButton;
		back.current?.focus({ preventScroll: true });
	};

	useEffect(
		() => () => {
			for (const t of timers.current) clearTimeout(t);
			stopWinSound();
		},
		[],
	);

	const save = useCallback(
		({
			order,
			guesses,
			tips,
		}: Pick<GameState, "order" | "guesses" | "tips">) => {
			const saved = savedNow(puzzle);
			// A tab where nothing was guessed does not undo what another one did.
			if (saved && saved.guesses.length > 0 && guesses.length === 0) return;
			// Counted in any tab is counted: once per device.
			recorded.current ||= saved?.recorded ?? false;
			progress.saveGame(puzzle.id, {
				v: 1,
				order: [...order],
				guesses: guesses.map((g) => [...g]),
				tips: [...tips],
				recorded: recorded.current,
			});
		},
		[progress, puzzle],
	);

	const { order, guesses, tips } = state;
	useEffect(() => {
		save({ order, guesses, tips });
	}, [save, order, guesses, tips]);

	// The one thing on the board that is not saved: a new release waits for it.
	const selecting = state.selected.length > 0;
	useEffect(() => (selecting ? holdReload() : undefined), [selecting]);

	const finish = useCallback(
		(final: GameState) => {
			// What a newer version saved of this puzzle may be in the stats already.
			if (isFromNewer(puzzle.id)) return;
			// The stats and the streak are those of the ordinary puzzles.
			if (kids) return;
			if (recorded.current || savedNow(puzzle)?.recorded) {
				// Another tab counted it, after this one read the stats.
				setStats(loadStats());
				return;
			}
			recorded.current = true;
			countFinish(final);
			const over = day.every(
				(p) => p.id === puzzle.id || isFinished(progressOf(p)),
			);
			const before = loadStats();
			const next =
				before &&
				recordResult(before, {
					won: status(final) === "won",
					daily: streak && { ...streak, over },
				});
			if (next) progress.saveStats(next);
			setStats(next);
			save(final);
		},
		[save, progress, day, streak, kids, puzzle],
	);

	/** Opens the end screen and gives the board back (only `Ver resultado` is left to press). */
	const openEnd = () => {
		setBusy(false);
		setShowEnd(true);
	};

	/** `Ver resultado`: opens the end screen now. A reveal still under way ends at once, so the board behind is whole. */
	const openEndNow = () => {
		for (const t of timers.current) clearTimeout(t);
		setToast(null);
		setCollapse(null);
		setRevealed(unsolvedGroups(state));
		setEndPending(false);
		openEnd();
	};

	/** The focus goes to the button that opens the end screen again, which takes its place on the page. */
	const closeEnd = () => {
		flushSync(() => setShowEnd(false));
		endButton.current?.focus({ preventScroll: true });
	};

	/** Brings `Ver resultado` into view when it appears, at a loss or when the end screen closes: on a short phone it is under the fold. */
	const showEndButton = useCallback(
		(button: HTMLButtonElement | null) => {
			endButton.current = button;
			button?.scrollIntoView({
				block: "nearest",
				behavior: reduced ? "instant" : "smooth",
			});
		},
		[reduced],
	);

	useEffect(() => {
		// Behind the menu the groups are not in sight: once it closes, the player has the whole time again.
		if (!endPending || menuOpen) return;
		const timer = setTimeout(() => {
			setEndPending(false);
			// Not under the tutorial, if the player is watching it.
			if (!tutorialOpen.current) setShowEnd(true);
		}, LOSS_END_SCREEN_MS);
		const cancelIfAway = () => {
			if (document.visibilityState === "hidden") setEndPending(false);
		};
		cancelIfAway();
		document.addEventListener("visibilitychange", cancelIfAway);
		return () => {
			clearTimeout(timer);
			document.removeEventListener("visibilitychange", cancelIfAway);
		};
	}, [endPending, menuOpen]);

	/** Total time of a collapse; zero under reduced motion, where the bar just appears. */
	const collapseMs = reduced ? 0 : MOTION.move + MOTION.merge;

	/** Gathers a group in the first row, then fades its tiles into the bar. */
	const collapseGroup = (
		group: Group,
		words: readonly string[],
		kind: Collapse["kind"],
		onDone: () => void,
	) => {
		if (reduced) {
			onDone();
			return;
		}
		setCollapse({ group, words, phase: "move", kind });
		later(
			() => setCollapse({ group, words, phase: "merge", kind }),
			MOTION.move,
		);
		later(() => {
			setCollapse(null);
			onDone();
		}, collapseMs);
	};

	/** After a loss, collapses the remaining groups one by one, easiest first, and leaves them in sight for a while. */
	const revealRemaining = (final: GameState) => {
		const remaining = unsolvedGroups(final);
		let visible = board(final);
		let at = 0;
		for (const group of remaining) {
			const words = raiseToTopRow(visible, group.words);
			visible = words.slice(GROUP_SIZE);
			const rest = visible;
			later(() => {
				collapseGroup(group, words, "reveal", () => {
					setRevealed((current) => [...current, group]);
					setRevealOrder(rest);
					if (group === remaining.at(-1)) setEndPending(true);
				});
			}, at);
			at += collapseMs + MOTION.revealGap;
		}
	};

	const onSubmit = () => {
		const { state: next, outcome } = submitGuess(state);
		if (outcome.kind === "repeat") {
			showToast("Ya lo intentaste");
			say(guessHeard(outcome, next));
			return;
		}
		if (playsWinSound(outcome, isSoundOn())) readyWinSound();
		void keepProgress();
		if (state.guesses.length === 0 && !savedNow(puzzle)?.guesses.length)
			countStart(puzzle);
		const guess = state.selected;
		setBusy(true);
		const bounceMs = reduced ? 0 : BOUNCE_TOTAL_MS;
		if (!reduced) {
			setBouncing(guess);
			later(() => setBouncing([]), bounceMs);
		}
		later(() => {
			setState(next);
			say(guessHeard(outcome, next));
			if (outcome.kind === "correct") {
				if (outcome.status === "won") finish(next);
				collapseGroup(
					outcome.group,
					raiseToTopRow(board(state), guess),
					"solve",
					() => {
						if (outcome.status !== "won") {
							setBusy(false);
							return;
						}
						playWinSound();
						if (!reduced) setCelebrating(true);
						later(openEnd, reduced ? 0 : MOTION.endScreenDelay);
					},
				);
				return;
			}
			if (!reduced) {
				setShaking(guess);
				later(() => setShaking([]), MOTION.shake);
			}
			if (outcome.kind === "one-away") showToast("¡Casi!");
			if (outcome.status === "lost") {
				finish(next);
				setBusy(false);
				later(() => revealRemaining(next), reduced ? 0 : MOTION.shake + 250);
				return;
			}
			later(() => setBusy(false), reduced ? 0 : MOTION.shake);
		}, bounceMs);
	};

	const onToggle = (word: string) => {
		// The board shows it by doing nothing.
		if (state.selected.length === GROUP_SIZE && !state.selected.includes(word))
			say("Solo puedes elegir cuatro.");
		setState((s) => toggleWord(s, word));
	};

	const onShuffle = () => {
		setState((s) => shuffleBoard(s));
		say("Tablero mezclado.");
	};

	/** What the buttons under the board do. Right after a tip, nothing: the page scrolls to it, and with large letters another button can stop under the finger, where a double tap would send the guess. */
	const unlessTipJustGiven = (press: () => void) => () => {
		if (!tipJustGiven.current) press();
	};

	/** Gives the next tip and brings it into view: on a short phone it opens under the fold. */
	const onTip = () => {
		tipJustGiven.current = true;
		afterDoubleTap(() => {
			tipJustGiven.current = false;
		});
		flushSync(() => setState(askTip));
		tipPanel.current?.scrollIntoView({
			block: "nearest",
			behavior: reduced ? "instant" : "smooth",
		});
	};

	const onShare = async () => {
		const result = await share(
			shareText(puzzle, guessDifficulties(state), tips.length),
		);
		if (result === "copied") showToast("Resultado copiado");
		if (result === "failed") showToast("No se pudo compartir");
	};

	const gameStatus = status(state);
	const playing = gameStatus === "playing";
	const revealedWords = new Set(revealed.flatMap((g) => g.words));
	const resting = (revealOrder ?? board(state)).filter(
		(w) => !revealedWords.has(w),
	);
	const words =
		collapse === null
			? resting
			: collapse.phase === "move"
				? collapse.words
				: collapse.words.slice(GROUP_SIZE);
	const bars = [...solvedGroups(state), ...revealed].filter(
		(g) => g !== collapse?.group,
	);
	const merging =
		collapse?.phase === "merge"
			? { group: collapse.group, words: collapse.words.slice(0, GROUP_SIZE) }
			: null;
	const selected =
		collapse?.phase === "move" && collapse.kind === "solve"
			? collapse.words.slice(0, GROUP_SIZE)
			: state.selected;

	const visibleTips = shownTips(state);
	const progressNow = (p: Puzzle) =>
		p.id === puzzle.id ? progressIn(state) : (saved.get(p.id) ?? "none");
	const next = day.find((p) => !isFinished(progressNow(p)));

	return (
		// On the way to its list it shrinks into this day, or its row (`pageChanges.ts`).
		<div
			className="flex flex-col gap-4"
			data-day={puzzle.date}
			data-puzzle={puzzle.id}
		>
			{/* While the boards slide (`pageChanges.css`), what is named here stays, and what differs turns into its new value. */}
			<div className="page-slides:[view-transition-name:about] text-center">
				<div className="flex flex-wrap items-center justify-center gap-x-2">
					<h1
						className="text-lg font-bold text-balance"
						ref={title}
						tabIndex={-1}
					>
						{kids ? (
							heading
						) : (
							<>
								<span className="page-slides:[view-transition-name:title] inline-block">
									{heading}
								</span>{" "}
								<span className="page-slides:[view-transition-name:number] inline-block">
									#{puzzle.id}
								</span>
							</>
						)}
					</h1>
					{kids ? null : (
						<span className="page-slides:[view-transition-name:mark] flex">
							<DifficultyIndicator
								showLabel
								tier={puzzle.difficulty}
								tiles={puzzle.tiles}
							/>
						</span>
					)}
					{puzzle.theme ? (
						<span className="page-slides:[view-transition-name:theme] flex">
							<ThemeMark showLabel theme={puzzle.theme} />
						</span>
					) : null}
				</div>
				{note}
				<NewerNotice puzzle={puzzle} />
				<p className="text-sm text-stone-600 dark:text-stone-400">
					<span className="page-slides:[view-transition-name:task] inline-block">
						Forma cuatro grupos de cuatro
					</span>{" "}
					<span className="page-slides:[view-transition-name:entries] inline-block">
						{entryName(puzzle)}.
					</span>
				</p>
			</div>
			<DaySwitch
				current={puzzle}
				day={day}
				home={home}
				progressOf={progressNow}
			/>
			<div
				className="page-slides:[view-transition-name:board] flex flex-col gap-4"
				{...boardKeys}
			>
				<Board
					bouncing={bouncing}
					disabled={!playing || busy}
					hinted={visibleTips.flatMap((tip) =>
						tip.kind === "pair" ? tip.words : [],
					)}
					labels={labels}
					merging={merging}
					onToggle={onToggle}
					selected={selected}
					shaking={shaking}
					solved={bars}
					words={words}
				/>
				<Mistakes left={mistakesLeft(state)} />
				{/* Tips open below the controls, so no button moves under the player's finger. */}
				<div
					className="scroll-mb-[max(1rem,env(safe-area-inset-bottom))]"
					ref={tipPanel}
				>
					<Controls
						canDeselect={state.selected.length > 0}
						canSubmit={state.selected.length === GROUP_SIZE}
						disabled={!playing || busy}
						onDeselect={unlessTipJustGiven(() =>
							setState((s) => clearSelection(s)),
						)}
						onShuffle={unlessTipJustGiven(onShuffle)}
						onSubmit={unlessTipJustGiven(onSubmit)}
						onTip={unlessTipJustGiven(onTip)}
						tipsLeft={tipsLeft(state)}
					/>
					<TipList puzzle={puzzle} tips={visibleTips} />
				</div>
			</div>
			<p className="sr-only" role="status">
				<span key={said.times}>{said.text}</span>
			</p>
			{!playing && !showEnd && !busy ? (
				<button
					className="mx-auto min-h-10 scroll-mb-[max(1rem,env(safe-area-inset-bottom))] rounded-full border border-stone-900 px-4 py-2 text-sm font-semibold hover:bg-stone-200 dark:border-stone-100 dark:hover:bg-stone-800"
					onClick={openEndNow}
					ref={showEndButton}
					type="button"
				>
					Ver resultado
				</button>
			) : null}
			<button
				aria-haspopup="dialog"
				className="page-slides:[view-transition-name:help] flex items-center gap-1.5 rounded-lg border border-stone-200 px-4 py-3 text-sm font-semibold hover:bg-stone-200 dark:border-stone-800 dark:hover:bg-stone-800"
				onClick={({ detail }) =>
					setTutorial({ first: false, byHand: detail === 0 })
				}
				ref={helpButton}
				type="button"
			>
				<PlayIcon className="size-2.5" />
				¿Cómo se juega?
			</button>
			{tutorial ? (
				<OverPage onClose={() => setTutorial(null)}>
					<Tutorial {...tutorial} onClose={closeTutorial} puzzle={puzzle} />
				</OverPage>
			) : null}
			<Toast message={showEnd ? null : toast} />
			{/* Not over the tutorial or the menu, which can be open since the confetti. */}
			{showEnd && !tutorial && !menuOpen ? (
				<OverPage onClose={() => setShowEnd(false)}>
					<EndScreen
						groups={puzzle.groups}
						home={home}
						labels={labels}
						mistakes={mistakesMade(state)}
						next={next}
						onClose={closeEnd}
						onShare={onShare}
						puzzle={puzzle}
						rows={guessDifficulties(state)}
						stats={stats}
						tips={tips.length}
						toast={toast}
						won={gameStatus === "won"}
					/>
				</OverPage>
			) : null}
			{/* After the end screen, to open over it. */}
			{celebrating ? (
				<Part>
					<Confetti onDone={() => setCelebrating(false)} />
				</Part>
			) : null}
		</div>
	);
}
