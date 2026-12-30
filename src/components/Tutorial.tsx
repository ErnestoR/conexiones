import {
	type MouseEvent,
	useEffect,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import type { Puzzle } from "~/data/schema";
import {
	advance,
	goBy,
	isRunning,
	startAt,
	togglePause,
} from "~/game/tutorial";
import { holdReload } from "~/offline/page";
import { PRIMARY_CLASS, SECONDARY_CLASS } from "./Controls";
import { HelpPanel } from "./HelpPanel";
import { LineIcon } from "./LineIcon";
import { openModal } from "./openModal";
import { PlayIcon } from "./PlayIcon";
import { TutorialStage } from "./TutorialStage";
import { type Scene, tutorialScenes } from "./tutorialScenes";
import { useReducedMotion } from "./useReducedMotion";

function subscribeToVisibility(onChange: () => void): () => void {
	document.addEventListener("visibilitychange", onChange);
	return () => document.removeEventListener("visibilitychange", onChange);
}

function usePageVisible(): boolean {
	return useSyncExternalStore(
		subscribeToVisibility,
		() => document.visibilityState === "visible",
		() => true,
	);
}

/** A click that no finger or mouse made: a key, or a screen reader. */
function isByKey(event: MouseEvent): boolean {
	return event.detail === 0;
}

/**
 * Where the demo is, and its clock: one timer for each moment, which starts
 * again after a pause, so there is always time to read. It runs only while
 * somebody can see it, and never under reduced motion, which shows how each
 * scene ends.
 */
function usePlayer(scenes: readonly Scene[], byHand: boolean, shown: boolean) {
	const reduced = useReducedMotion();
	const visible = usePageVisible();
	const [head, setHead] = useState(() => startAt(!byHand));
	const beats = useMemo(
		() => scenes.map(({ frames }) => (reduced ? 1 : frames.length)),
		[scenes, reduced],
	);
	const scene = scenes[head.scene] as Scene;
	const frame = (
		reduced ? scene.frames.at(-1) : scene.frames[head.beat]
	) as Scene["frames"][number];
	const running = shown && visible && !reduced && isRunning(head, beats);
	useEffect(() => {
		if (!running) return;
		const timer = setTimeout(() => setHead(advance(head, beats)), frame.ms);
		return () => clearTimeout(timer);
	}, [running, head, beats, frame]);
	return {
		scene,
		frame,
		reduced,
		/** Whether it goes on to the next scene without a tap. */
		auto: head.auto && !reduced,
		number: head.scene + 1,
		isLast: head.scene === scenes.length - 1,
		go: (by: 1 | -1) => setHead((now) => goBy(now, by, beats)),
		again: () => setHead(({ auto }) => startAt(auto)),
		toggle: () => setHead(togglePause),
		/** From here on, every scene waits. */
		waitForTaps: () => setHead((now) => ({ ...now, auto: false })),
	};
}

const ICON = { className: "size-4 shrink-0", width: 3 };

const button = "flex items-center justify-center gap-1.5 whitespace-nowrap";
/** The name of a button that shows only its icon where three do not fit in a row. */
const iconOnly = "narrow:sr-only";
/** 36px tall, right under the notch and with no room to grow; a tap counts 2px above and below it too. */
const link =
	"relative after:absolute after:inset-x-0 after:-inset-y-0.5 rounded-full px-2.5 py-2 text-sm font-semibold whitespace-nowrap underline underline-offset-4 hover:bg-stone-200 dark:hover:bg-stone-800";

/**
 * A demonstration of the game that plays itself, over the page: the puzzle
 * behind it stays as it was. Whoever uses the keyboard or a screen reader, or
 * asked for less motion, goes through the same scenes by hand.
 */
export function Tutorial({
	puzzle,
	first,
	byHand,
	onClose,
}: {
	/** The open puzzle: the demo is like it, with words or with pictures. */
	puzzle: Pick<Puzzle, "audience" | "tiles">;
	/** It opened by itself, for somebody who has not played yet. */
	first: boolean;
	byHand: boolean;
	onClose: () => void;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	const mainButton = useRef<HTMLButtonElement>(null);
	const pauseButton = useRef<HTMLButtonElement>(null);
	const titleId = useId();
	const [rules, setRules] = useState(false);
	const { audience, tiles } = puzzle;
	const scenes = useMemo(
		() => tutorialScenes({ audience, tiles }),
		[audience, tiles],
	);
	const player = usePlayer(scenes, byHand, !rules);
	const { scene, isLast, auto, reduced } = player;

	useLayoutEffect(() => {
		if (dialog.current?.open) return;
		openModal(dialog.current);
		// First, the button that stops it: nobody has to look for it.
		(pauseButton.current ?? mainButton.current)?.focus({ preventScroll: true });
	}, []);
	// Opened by itself, it would not open again after a reload.
	useEffect(() => holdReload(), []);

	const close = () => dialog.current?.close();
	const goByTap = (by: 1 | -1) => (event: MouseEvent) => {
		if (isByKey(event)) player.waitForTaps();
		player.go(by);
	};

	return (
		<dialog
			aria-labelledby={titleId}
			className="safe-p-4 page-changes:[view-transition-name:tutorial] page-changes:[view-transition-class:dialog] page-changes:backdrop:[view-transition-name:shade] page-changes:backdrop:[view-transition-class:dialog] animate-pop sideways:h-dvh sideways:max-w-none sideways:rounded-none m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto overscroll-contain bg-stone-50 text-stone-900 [container:tutorial/size] backdrop:bg-black/50 motion-reduce:animate-none sm:m-auto sm:h-[min(46rem,92dvh)] sm:max-w-lg sm:rounded-2xl sm:shadow-xl dark:bg-stone-900 dark:text-stone-100"
			onClose={onClose}
			onKeyDown={(event) => {
				if (event.key === "Tab") player.waitForTaps();
			}}
			ref={dialog}
		>
			<div
				className={`short:gap-2 flex flex-col gap-3 ${rules ? "" : "sideways:grid sideways:grid-cols-2 sideways:grid-rows-[auto_auto_1fr_auto] sideways:gap-x-6 h-full"}`}
			>
				<div className="flex flex-wrap items-center justify-between gap-x-1">
					<h2 className="narrow:sr-only font-bold" id={titleId}>
						{rules ? "Las reglas" : "¿Cómo se juega?"}
					</h2>
					<div className="narrow:-ml-2.5 -mr-2.5 flex">
						<button
							className={link}
							onClick={() => setRules(!rules)}
							type="button"
						>
							{rules ? "Demostración" : "Reglas"}
						</button>
						<button className={link} onClick={close} type="button">
							{first ? "Saltar" : "Cerrar"}
						</button>
					</div>
				</div>
				{rules ? (
					<div className="text-sm leading-relaxed">
						<HelpPanel puzzle={puzzle} />
					</div>
				) : (
					<>
						<div aria-hidden="true" className="flex gap-1">
							{scenes.map(({ name }, i) => (
								<span
									className={`h-1 flex-1 rounded-full bg-stone-900 dark:bg-stone-100 ${i < player.number ? "" : "opacity-20"}`}
									key={name}
								/>
							))}
						</div>
						<div
							aria-atomic="true"
							aria-live="polite"
							className="short:min-h-20 short:text-sm min-h-25 shrink-0"
						>
							<p className="short:text-base short:leading-5 text-xl leading-7 font-black text-balance">
								{scene.title}
							</p>
							<p>{scene.text}</p>
							<p className="sr-only">
								{scene.heard} Paso {player.number} de {scenes.length}.
							</p>
						</div>
						{/* On a phone held sideways, next to everything else. */}
						<div className="sideways:col-start-2 sideways:row-span-4 sideways:row-start-1 short:min-h-36 min-h-48 flex-1">
							<TutorialStage
								frame={player.frame}
								puzzle={puzzle}
								scene={scene.name}
							/>
						</div>
						{/* The last two buttons change what they do at the end, and stay in the page, so the focus does too. */}
						<div className="narrow:gap-1 flex flex-wrap gap-1.5">
							<button
								aria-label="Anterior"
								className={`${SECONDARY_CLASS} ${button} narrow:px-2! px-3!`}
								onClick={goByTap(-1)}
								type="button"
							>
								<LineIcon {...ICON} path="m15 5-7 7 7 7" />
							</button>
							{isLast || !reduced ? (
								<button
									className={`${SECONDARY_CLASS} ${button} flex-auto px-2!`}
									onClick={isLast ? player.again : player.toggle}
									ref={pauseButton}
									type="button"
								>
									{isLast ? (
										"Ver otra vez"
									) : auto ? (
										<>
											<LineIcon {...ICON} path="M8 5v14M16 5v14" />
											<span className={iconOnly}>Pausar</span>
										</>
									) : (
										<>
											<PlayIcon className="narrow:size-4 size-3 shrink-0" />
											<span className={iconOnly}>Reproducir</span>
										</>
									)}
								</button>
							) : null}
							<button
								className={`${PRIMARY_CLASS} ${button} flex-auto px-2!`}
								onClick={isLast ? close : goByTap(1)}
								ref={mainButton}
								type="button"
							>
								{isLast
									? first
										? "Empezar a jugar"
										: "Volver al juego"
									: "Siguiente"}
							</button>
						</div>
					</>
				)}
			</div>
		</dialog>
	);
}
