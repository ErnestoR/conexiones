import {
	type ReactNode,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
} from "react";
import { DEMOS, type Demo, demoFor } from "~/data/demos";
import {
	FIRST_DATE,
	isKids,
	PUZZLE_TYPES,
	type Puzzle,
	type PuzzleType,
	pictogramLabels,
} from "~/data/schema";
import { dateOf, dayOf } from "~/game/daily";
import { GROUP_SIZE, mistakesLeft } from "~/game/engine";
import type { Progress } from "~/game/progress";
import { shownTips, tipsLeft } from "~/game/tips";
import type { Frame, SceneName } from "~/game/tutorial";
import { Board } from "./Board";
import { ShuffleButton, SubmitButton, TipButton } from "./Controls";
import { Header } from "./Header";
import { Mistakes } from "./Mistakes";
import { ResultsCalendar } from "./ResultsCalendar";
import { TipList } from "./TipList";
import { Toast } from "./Toast";

/**
 * Shrinks what it holds, as a picture of the game, until all of it is in sight.
 * What it holds gets wider to make up for it, so its lines break elsewhere and
 * it has to be measured again. It only ever shrinks while the room stays the
 * same, or it could go back and forth between two sizes.
 */
function Fit({ children }: { children: ReactNode }) {
	const room = useRef<HTMLDivElement>(null);
	const content = useRef<HTMLDivElement>(null);
	const last = useRef({ width: 0, height: 0, scale: 1 });
	const resize = useCallback(() => {
		if (!room.current || !content.current) return;
		const { clientWidth: width, clientHeight: height } = room.current;
		const { style } = content.current;
		const same = last.current.width === width && last.current.height === height;
		let scale = same ? last.current.scale : 1;
		for (let tries = 0; tries < 9; tries++) {
			style.width = `${100 / scale}%`;
			const fitting = height / content.current.offsetHeight;
			if (fitting >= scale) break;
			scale = fitting;
		}
		last.current = { width, height, scale };
		style.transform = `scale(${scale})`;
	}, []);
	useLayoutEffect(resize);
	useEffect(() => {
		const observer = new ResizeObserver(resize);
		if (room.current) observer.observe(room.current);
		return () => observer.disconnect();
	}, [resize]);
	return (
		<div className="relative size-full" ref={room}>
			<div className="absolute top-0 left-0 origin-top-left" ref={content}>
				{children}
			</div>
		</div>
	);
}

/** In a small room the tiles and the bars are lower, so that the words in them can be larger. */
const LOW_TILES = "short:[&_.h-16]:h-11 short:[&_.min-h-16]:min-h-11";

/** The board that plays by itself, with the game's own pieces. */
function DemoBoard({
	demo,
	frame,
	named,
}: {
	demo: Demo;
	frame: Frame;
	/** The bars say what kind of group each is, not its category. */
	named: boolean;
}) {
	const { game, words, selected } = frame;
	const tips = shownTips(game);
	const over = words.length === 0;
	const solved = named
		? frame.solved.map((group, i) => ({
				...group,
				category: demo.kinds[i]?.name ?? group.category,
			}))
		: frame.solved;
	return (
		<div className={`short:gap-2 relative flex flex-col gap-4 ${LOW_TILES}`}>
			<Board
				bouncing={frame.bouncing}
				disabled={false}
				hinted={tips.flatMap((tip) => (tip.kind === "pair" ? tip.words : []))}
				labels={pictogramLabels(demo.puzzle)}
				merging={frame.merging}
				onToggle={() => {}}
				selected={selected}
				shaking={frame.shaking}
				solved={solved}
				words={words}
			/>
			<Mistakes left={mistakesLeft(game)} />
			<div>
				<div className="flex justify-center gap-2">
					<TipButton
						disabled={over}
						left={tipsLeft(game)}
						pressed={frame.pressed === "tip"}
					/>
					<ShuffleButton
						disabled={over}
						pressed={frame.pressed === "shuffle"}
					/>
					<SubmitButton
						disabled={selected.length < GROUP_SIZE}
						pressed={frame.pressed === "submit"}
					/>
				</div>
				{/* Room for the tip of the moment, so that the board keeps its size, and for `¡Casi!`, which would cover a group on the board. */}
				<div className="relative flow-root min-h-[3.875rem]">
					<TipList puzzle={demo.puzzle} tips={tips.slice(-1)} />
					<Toast
						message={frame.oneAway ? "¡Casi!" : null}
						place="absolute top-4"
					/>
				</div>
			</div>
		</div>
	);
}

/** The calendar's invented month: today is the 17th. */
const TODAY = dayOf(FIRST_DATE) + 16;
/** The results of its days until today, by type: won, lost, still being played or not played. */
const RESULTS: Record<PuzzleType, string> = {
	easy: "wwwlww-wwwwwlwww-",
	medium: "wlww-w-wwlww-wwp-",
	hard: "lw-w-w-lw-wwlw---",
	pictogram: "ww-lww-wwwwlwww--",
};
const PROGRESS: Record<string, Progress> = {
	w: "won",
	l: "lost",
	p: "playing",
};

/** An invented month of puzzles, with the results of somebody who plays most days. */
function demoMonth({ puzzle }: Demo) {
	const progress = new Map<number, Progress>();
	const types: readonly PuzzleType[] = isKids(puzzle) ? ["easy"] : PUZZLE_TYPES;
	const puzzles = types.flatMap((type, place) =>
		Array.from({ length: 31 }, (_, i): Puzzle => {
			const id = place * 31 + i + 1;
			progress.set(id, PROGRESS[RESULTS[type][i] ?? ""] ?? "none");
			const date = dateOf(dayOf(FIRST_DATE) + i);
			// The calendar tells a type by these two, and reads nothing else.
			return type === "pictogram"
				? { ...DEMOS.ordinary.pictogram.puzzle, id, date }
				: { ...DEMOS.ordinary.text.puzzle, id, date, difficulty: type };
		}),
	);
	return {
		puzzles,
		progressOf: ({ id }: Puzzle) => progress.get(id) ?? "none",
	};
}

/** The top bar, with the link that the sentence is about marked. */
function MarkedHeader({ mark }: { mark: string }) {
	return (
		<div
			className={`mb-3 rounded-lg border-x border-t border-stone-200 dark:border-stone-800 ${mark}`}
		>
			<Header shell={false} />
		</div>
	);
}

const MARK = {
	archive:
		"[&_a[href$='/archivo']]:outline-3 [&_a[href$='/archivo']]:outline-amber-500",
	days: "[&_a[href$='/ninos/dias']]:outline-3 [&_a[href$='/ninos/dias']]:outline-amber-500",
	kids: "[&_a[href$='/ninos']]:outline-3 [&_a[href$='/ninos']]:outline-amber-500",
};

function DemoCalendar({ demo }: { demo: Demo }) {
	const kids = isKids(demo.puzzle);
	return (
		<>
			<MarkedHeader mark={kids ? MARK.days : MARK.archive} />
			{/* In a small room, only the weeks until today's, with larger numbers, so that they can be read. */}
			<div className="short:[&_table_.text-xs]:text-base short:[&_tbody_tr:nth-child(n+4)]:hidden [&>section]:mb-0">
				<ResultsCalendar
					{...demoMonth(demo)}
					kids={kids}
					legend={false}
					month={FIRST_DATE.slice(0, 7)}
					onMonth={() => {}}
					today={TODAY}
				/>
			</div>
		</>
	);
}

/** The way into the kids section, and what one of its boards looks like. */
function DemoKids({ demo }: { demo: Demo }) {
	const { puzzle } = DEMOS.kids[demo.puzzle.tiles];
	return (
		<>
			<MarkedHeader mark={MARK.kids} />
			<p className="mt-6 mb-3 text-center text-lg font-bold">
				Conexiones para niños
			</p>
			<div className={LOW_TILES}>
				<Board
					bouncing={[]}
					disabled={false}
					hinted={[]}
					labels={pictogramLabels(puzzle)}
					merging={null}
					onToggle={() => {}}
					selected={[]}
					shaking={[]}
					solved={[]}
					words={puzzle.words}
				/>
			</div>
		</>
	);
}

/**
 * What the tutorial shows at one moment. Nobody can touch it or walk into it
 * with the keyboard, and a screen reader hears the sentences instead.
 */
export function TutorialStage({
	puzzle,
	scene,
	frame,
}: {
	puzzle: Pick<Puzzle, "audience" | "tiles">;
	scene: SceneName;
	frame: Frame;
}) {
	const demo = demoFor(puzzle);
	const shown = scene === "calendar" || scene === "kids" ? scene : "board";
	return (
		<div className="size-full" data-scene={scene} inert>
			<Fit key={shown}>
				{shown === "calendar" ? <DemoCalendar demo={demo} /> : null}
				{shown === "kids" ? <DemoKids demo={demo} /> : null}
				{shown === "board" ? (
					<DemoBoard
						demo={demo}
						frame={frame}
						named={scene === "kinds" || scene === "end"}
					/>
				) : null}
			</Fit>
		</div>
	);
}
