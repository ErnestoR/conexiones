import { useCallback, useEffect, useRef, useState } from "react";
import { puzzles } from "~/data/puzzles";
import type { Group, Puzzle } from "~/data/schema";
import { dailyPuzzleIndex, dayNumber } from "~/game/daily";
import {
	board,
	clearSelection,
	createGame,
	type GameState,
	GROUP_SIZE,
	guessDifficulties,
	mistakesLeft,
	mistakesMade,
	restoreGame,
	shuffleBoard,
	solvedGroups,
	status,
	submitGuess,
	toggleWord,
	unsolvedGroups,
} from "~/game/engine";
import { share, shareText } from "~/game/share";
import {
	loadGame,
	loadStats,
	recordResult,
	type Stats,
	saveGame,
	saveStats,
} from "~/game/storage";
import { Board } from "./Board";
import { Controls } from "./Controls";
import { EndScreen } from "./EndScreen";
import { HelpPanel } from "./HelpPanel";
import { Mistakes } from "./Mistakes";
import { Toast } from "./Toast";

interface GameProps {
	puzzle: Puzzle;
	heading: string;
}

const TOAST_MS = 1800;
const REVEAL_DELAY_MS = 900;

export function Game({ puzzle, heading }: GameProps) {
	const [state, setState] = useState<GameState>(() => createGame(puzzle));
	const [loaded, setLoaded] = useState(false);
	const [toast, setToast] = useState<string | null>(null);
	const [shaking, setShaking] = useState(false);
	const [revealed, setRevealed] = useState<Group[]>([]);
	const [showEnd, setShowEnd] = useState(false);
	const [stats, setStats] = useState<Stats | null>(null);
	const recorded = useRef(false);
	const dailyDay = useRef<number | null>(null);
	const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

	const later = useCallback((fn: () => void, ms: number) => {
		timers.current.push(setTimeout(fn, ms));
	}, []);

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

	// Everything that reads the browser happens after hydration: saved progress,
	// stats, and whether this is today's puzzle (which depends on the local date).
	useEffect(() => {
		const index = puzzles.findIndex((p) => p.id === puzzle.id);
		dailyDay.current =
			index === dailyPuzzleIndex(puzzles.length) ? dayNumber() : null;
		const saved = loadGame(puzzle.id);
		if (saved) {
			const restored = restoreGame(puzzle, saved);
			recorded.current = saved.recorded;
			setState(restored);
			if (status(restored) !== "playing") {
				setRevealed(unsolvedGroups(restored));
				setShowEnd(true);
			}
		}
		setStats(loadStats());
		setLoaded(true);
		return () => {
			for (const t of timers.current) clearTimeout(t);
		};
	}, [puzzle]);

	useEffect(() => {
		if (!loaded) return;
		saveGame(puzzle.id, {
			v: 1,
			order: [...state.order],
			guesses: state.guesses.map((g) => [...g]),
			recorded: recorded.current,
		});
	}, [loaded, puzzle.id, state.order, state.guesses]);

	const finish = useCallback(
		(final: GameState) => {
			if (!recorded.current) {
				recorded.current = true;
				const next = recordResult(loadStats(), {
					won: status(final) === "won",
					dailyDay: dailyDay.current,
				});
				saveStats(next);
				setStats(next);
				saveGame(puzzle.id, {
					v: 1,
					order: [...final.order],
					guesses: final.guesses.map((g) => [...g]),
					recorded: true,
				});
			}
		},
		[puzzle.id],
	);

	const onSubmit = () => {
		const { state: next, outcome } = submitGuess(state);
		if (outcome.kind === "repeat") {
			showToast("Ya lo intentaste");
			return;
		}
		setState(next);
		if (outcome.kind === "correct") {
			if (outcome.status === "won") {
				finish(next);
				later(() => setShowEnd(true), 1200);
			}
			return;
		}
		setShaking(true);
		later(() => setShaking(false), 450);
		if (outcome.kind === "one-away") showToast("¡Casi!");
		if (outcome.status === "lost") {
			finish(next);
			const remaining = unsolvedGroups(next);
			remaining.forEach((_, i) => {
				later(
					() => setRevealed(remaining.slice(0, i + 1)),
					700 + REVEAL_DELAY_MS * i,
				);
			});
			later(
				() => setShowEnd(true),
				700 + REVEAL_DELAY_MS * remaining.length + 600,
			);
		}
	};

	const onShare = async () => {
		const result = await share(shareText(puzzle.id, guessDifficulties(state)));
		if (result === "copied") showToast("Resultado copiado");
		if (result === "failed") showToast("No se pudo compartir");
	};

	const gameStatus = status(state);
	const solved = solvedGroups(state);
	const revealedWords = new Set(revealed.flatMap((g) => g.words));
	const words = board(state).filter((w) => !revealedWords.has(w));
	const playing = gameStatus === "playing";

	return (
		<div className="flex flex-col gap-4">
			<div className="text-center">
				<h1 className="text-lg font-bold">{heading}</h1>
				<p className="text-sm text-stone-600 dark:text-stone-400">
					Forma cuatro grupos de cuatro palabras.
				</p>
			</div>
			<Board
				disabled={!playing}
				onToggle={(word) => setState((s) => toggleWord(s, word))}
				selected={state.selected}
				shaking={shaking}
				solved={[...solved, ...revealed]}
				words={words}
			/>
			<Mistakes left={mistakesLeft(state)} />
			<Controls
				canDeselect={state.selected.length > 0}
				canSubmit={state.selected.length === GROUP_SIZE}
				disabled={!playing}
				onDeselect={() => setState((s) => clearSelection(s))}
				onShuffle={() => setState((s) => shuffleBoard(s))}
				onSubmit={onSubmit}
			/>
			{!playing && !showEnd ? (
				<button
					className="mx-auto rounded-full border border-stone-900 px-4 py-2 text-sm font-semibold hover:bg-stone-200 dark:border-stone-100 dark:hover:bg-stone-800"
					onClick={() => setShowEnd(true)}
					type="button"
				>
					Ver resultado
				</button>
			) : null}
			<HelpPanel />
			<Toast message={toast} />
			{showEnd ? (
				<EndScreen
					groups={puzzle.groups}
					mistakes={mistakesMade(state)}
					onClose={() => setShowEnd(false)}
					onShare={onShare}
					puzzleId={puzzle.id}
					rows={guessDifficulties(state)}
					stats={stats}
					won={gameStatus === "won"}
				/>
			) : null}
		</div>
	);
}
