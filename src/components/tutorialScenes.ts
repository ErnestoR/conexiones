import { type Demo, demoFor } from "~/data/demos";
import { isKids, type Puzzle } from "~/data/schema";
import { shownTips, type Tip } from "~/game/tips";
import {
	entryNames,
	type Frame,
	groupOfScene,
	playDemo,
	type SceneName,
} from "~/game/tutorial";
import { entryName } from "./entryName";
import { BOUNCE_TOTAL_MS, MOTION } from "./motion";
import { pairTip } from "./TipList";

/** Pace of the demo's taps, slow enough to follow with the eyes. The rest is the game's own. */
const TIMES = {
	lead: 500,
	tap: 360,
	press: 380,
	bounce: BOUNCE_TOTAL_MS,
	move: MOTION.move,
	merge: MOTION.merge,
	shake: MOTION.shake,
	notice: 1400,
};

/** Time to find a new sentence. */
const LOOK_MS = 900;
/** Reading time of a letter, 18 a second, for who reads while the board moves. */
const LETTER_MS = 55;
/** Reading time of a word in the kids section, 110 a minute. A child looks at the board first or reads first, so none of it is while something moves. */
const KIDS_WORD_MS = 60_000 / 110;
/** From the last thing that moves to the next scene, at least: longer to take in what joined a group, and to look at the tiles that a scene is about. */
const REST_MS = { group: 2300, tiles: 3000, other: 1300 };
/** Their sentence is about some of the tiles: which four look right, which one was wrong, which two go together. */
const TILE_SCENES: ReadonlySet<SceneName> = new Set([
	"doubt",
	"oneAway",
	"pair",
]);

export interface Scene {
	name: SceneName;
	title: string;
	text: string;
	/** What happens on the board, for who only hears the tutorial. */
	heard: string;
	/** How many words there are to read: the sentence, and what a tip says on the board. */
	words: number;
	/** The last one stays until there was time to read the sentence. */
	frames: readonly Frame[];
}

interface Sentence {
	title: string;
	text: string;
}

type Asked = Pick<Puzzle, "audience" | "tiles">;
type Texts = Partial<Record<SceneName, Sentence>>;

/** What the help and the tutorial call the entries of an ordinary puzzle. Both are feminine, so every sentence agrees with either. */
export function helpEntries({
	tiles,
}: Pick<Puzzle, "tiles">): "palabras" | "imágenes" {
	return tiles === "pictogram" ? "imágenes" : "palabras";
}

function ordinaryTexts(puzzle: Asked, { trap, odd }: Demo): Texts {
	return {
		start: {
			title: "Cuatro grupos de cuatro",
			text: `Busca cuatro ${helpEntries(puzzle)} que vayan juntas y pulsa «Enviar». Cada grupo puede ser muy distinto.`,
		},
		shuffle: {
			title: "Mezclar",
			text: "Otro orden da nuevas ideas, y no cuesta nada.",
		},
		doubt: { title: "¿Y estas cuatro?", text: trap },
		oneAway: {
			title: "¡Casi!",
			text: `Tres van juntas y una no: aquí, ${odd}. Cuesta un error, y con cuatro pierdes.`,
		},
		clue: {
			title: "Pista 1: una idea",
			text: "Si te atoras, pulsa «Pista».",
		},
		pair: { title: "Pista 2: una pareja", text: "Marca dos que van juntas." },
		category: {
			title: "Pista 3: el grupo",
			text: "Las pistas no cuentan como errores.",
		},
		kinds: {
			title: "Cuatro grupos, cuatro tipos",
			text: "¿No ves un grupo? Piensa en otro tipo.",
		},
		calendar: {
			title: "Tu calendario, en «Archivo»",
			text: "Ahí ves tus resultados y juegas los que te faltan. Cada día abre a la medianoche.",
		},
		kids: {
			title: "Para niños",
			text: "La carita abre rompecabezas sencillos, aparte de tu racha y tus estadísticas.",
		},
		end: {
			title: "¡Listo!",
			text: "Los colores van del grupo más fácil al más difícil. Puedes ver esto otra vez en «¿Cómo se juega?».",
		},
	};
}

/** The same in fewer and simpler words, and only about the kids section: it has no `kids` scene. */
function kidsTexts(puzzle: Asked, { trap, odd }: Demo): Texts {
	const entries = entryName(puzzle);
	const [these, together, one] =
		entries === "palabras"
			? ["estas", "juntas", "una"]
			: ["estos", "juntos", "uno"];
	return {
		start: {
			title: "¡Cuatro grupos diferentes!",
			text: `Busca cuatro ${entries} que vayan ${together} y toca «Enviar».`,
		},
		shuffle: { title: "Mezclar", text: "Cambia el orden. No cuesta nada." },
		doubt: { title: `¿Y ${these} cuatro?`, text: trap },
		oneAway: {
			title: "¡Casi!",
			text: `Tres van ${together} y ${one} no: ${odd}. Al cuarto error, se acaba.`,
		},
		clue: {
			title: "Pista 1: una idea",
			text: "¿No sabes cuál? Toca «Pista».",
		},
		pair: {
			title: "Pista 2: una pareja",
			text: "¡Las pistas no son errores!",
		},
		category: { title: "Pista 3: el grupo", text: "Te dice cuál es." },
		kinds: {
			title: "¡Los cuatro grupos!",
			text: "Mira qué diferentes son.",
		},
		calendar: {
			title: "Otros días, en «Días»",
			text: "Juega los que te faltan. El candado se abre en su día.",
		},
		end: {
			title: "¡Ya sabes jugar!",
			text: "Para ver esto otra vez, toca «¿Cómo se juega?».",
		},
	};
}

function tipHeard(demo: Demo, tip: Tip | undefined): string {
	switch (tip?.kind) {
		case "clue":
			return `En el ejemplo dice: ${tip.clue}`;
		case "pair":
			return `En el ejemplo son ${entryNames(demo, tip.words)}.`;
		case "category":
			return `En el ejemplo es «${tip.category}».`;
		default:
			return "";
	}
}

/** How many words somebody reads: `«Enviar».` is one, `___` is none. */
export function countWords(text: string): number {
	return text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

/** What a tip says on the board, which a child reads too. */
function tipText(puzzle: Asked, tip: Tip | undefined): string {
	switch (tip?.kind) {
		case "clue":
			return tip.clue;
		case "pair":
			return pairTip(puzzle);
		case "category":
			return `Busca el grupo «${tip.category}»`;
		default:
			return "";
	}
}

/** What a scene does on the board that its sentence does not say. */
function heardIn(demo: Demo, name: SceneName, end: Frame): string {
	const group = groupOfScene(demo, name);
	if (group) return `Se forma el grupo «${group.category}».`;
	switch (name) {
		case "doubt":
			return `En el ejemplo se envían ${entryNames(demo, end.selected)}.`;
		case "clue":
		case "pair":
		case "category":
			return tipHeard(demo, shownTips(end.game).at(-1));
		default:
			return "";
	}
}

/** The whole tutorial for a puzzle's section and tiles: every scene with its sentence, and what the board shows and for how long. */
export function tutorialScenes(puzzle: Asked): Scene[] {
	const demo = demoFor(puzzle);
	const kids = isKids(puzzle);
	const [yellow, green, blue, purple] = demo.kinds.map(({ name, text }) => ({
		title: name,
		text,
	}));
	const texts: Texts = {
		...(kids ? kidsTexts : ordinaryTexts)(puzzle, demo),
		yellow,
		green,
		blue,
		purple,
	};
	return playDemo(demo, TIMES).flatMap(({ name, frames }) => {
		const sentence = texts[name];
		const end = frames.at(-1);
		if (!sentence || !end) return [];
		const moving = frames.slice(0, -1).reduce((sum, { ms }) => sum + ms, 0);
		const { title, text } = sentence;
		const tip = shownTips(end.game).at(-1);
		const words = countWords(`${title} ${text} ${tipText(puzzle, tip)}`);
		const letters =
			title.length + text.length + (tip?.kind === "clue" ? tip.clue.length : 0);
		const rest = groupOfScene(demo, name)
			? REST_MS.group
			: TILE_SCENES.has(name)
				? REST_MS.tiles
				: REST_MS.other;
		const reading = kids
			? words * KIDS_WORD_MS + Math.max(0, LOOK_MS - moving)
			: LOOK_MS + letters * LETTER_MS - moving;
		return [
			{
				name,
				...sentence,
				heard: heardIn(demo, name, end),
				words,
				frames: [
					...frames.slice(0, -1),
					{ ...end, ms: Math.max(rest, reading) },
				],
			},
		];
	});
}

export function sceneMs({ frames }: Pick<Scene, "frames">): number {
	return frames.reduce((sum, { ms }) => sum + ms, 0);
}
