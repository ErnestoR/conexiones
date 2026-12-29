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

/** Pace of the demo's taps, slow enough to follow with the eyes. The rest is the game's own. */
const TIMES = {
	lead: 500,
	tap: 360,
	press: 380,
	bounce: BOUNCE_TOTAL_MS,
	move: MOTION.move,
	merge: MOTION.merge,
	shake: MOTION.shake,
};

/** Time to find a new sentence, and to read each of its letters: 18 a second, 15 in the kids section. */
const LOOK_MS = 900;
const LETTER_MS = { ordinary: 55, kids: 66 };
/** From the last thing that moves to the next scene: longer once a group is in its bar, to take in what joined it. */
const REST_MS = { group: 2400, other: 1300 };

export interface Scene {
	name: SceneName;
	title: string;
	text: string;
	/** What happens on the board, for who only hears the tutorial. */
	heard: string;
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

function ordinaryTexts(puzzle: Asked, { trap }: Demo): Texts {
	return {
		start: {
			title: "Cuatro grupos de cuatro",
			text: `Busca ${helpEntries(puzzle)} que van juntas. Cada grupo puede ser de un tipo muy distinto.`,
		},
		shuffle: {
			title: "Mezclar",
			text: "Otro orden ayuda a ver otras conexiones, y no cuesta nada.",
		},
		doubt: { title: "¿Y estas cuatro?", text: trap },
		oneAway: {
			title: "¡Casi!",
			text: "Tres van juntas y una es de otro grupo. Es un error: al cuarto se acaba la partida.",
		},
		clue: {
			title: "Pista 1: una idea",
			text: "Si te atoras, pulsa «Pista».",
		},
		pair: { title: "Pista 2: una pareja", text: "Marca dos que van juntas." },
		category: {
			title: "Pista 3: el nombre del grupo",
			text: "Las pistas no cuentan como errores.",
		},
		kinds: {
			title: "Cuatro grupos, cuatro tipos",
			text: "Los colores van del más fácil al más difícil.",
		},
		calendar: {
			title: "Tu calendario, en «Archivo»",
			text: "Ahí ves tus resultados y juegas los que te faltan. Cada día se abre a la medianoche.",
		},
		kids: {
			title: "Para niños",
			text: "La carita abre un rompecabezas sencillo al día, aparte de tu racha y tus estadísticas.",
		},
		end: {
			title: "¡Listo!",
			text: "Puedes ver esto otra vez en «¿Cómo se juega?».",
		},
	};
}

/** The same in fewer and simpler words, and only about the kids section: it has no `kids` scene. */
function kidsTexts(puzzle: Asked, { trap }: Demo): Texts {
	const entries = entryName(puzzle);
	const [these, together, one] =
		entries === "palabras"
			? ["estas", "juntas", "una"]
			: ["estos", "juntos", "uno"];
	return {
		start: {
			title: "Cuatro grupos de cuatro",
			text: `Busca ${entries} que van ${together}. ¡Cada grupo es diferente!`,
		},
		shuffle: {
			title: "Mezclar",
			text: "¿No ves otro grupo? Cambia el orden. No cuesta nada.",
		},
		doubt: { title: `¿Y ${these} cuatro?`, text: trap },
		oneAway: {
			title: "¡Casi!",
			text: `Tres van ${together} y ${one} es de otro grupo. Puedes fallar tres veces. A la cuarta, se acaba.`,
		},
		clue: {
			title: "Pista 1: una idea",
			text: "¿No sabes cuál sigue? Toca «Pista».",
		},
		pair: {
			title: "Pista 2: una pareja",
			text: `Marca dos que van ${together}.`,
		},
		category: {
			title: "Pista 3: el grupo",
			text: "Te dice cuál es. ¡Las pistas no son errores!",
		},
		kinds: {
			title: "¡Los cuatro grupos!",
			text: "Mira qué diferentes son.",
		},
		calendar: {
			title: "Otros días, en «Días»",
			text: "Ahí ves cómo te fue y juegas los que te faltan. Los del candado se abren cuando llega su día.",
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
		// The first tip is a sentence too, on the board.
		const [clue] = name === "clue" ? shownTips(end.game) : [];
		const letters =
			sentence.title.length +
			sentence.text.length +
			(clue?.kind === "clue" ? clue.clue.length : 0);
		const reading = LOOK_MS + letters * LETTER_MS[kids ? "kids" : "ordinary"];
		const rest = REST_MS[groupOfScene(demo, name) ? "group" : "other"];
		return [
			{
				name,
				...sentence,
				heard: heardIn(demo, name, end),
				frames: [
					...frames.slice(0, -1),
					{ ...end, ms: Math.max(rest, reading - moving) },
				],
			},
		];
	});
}

export function sceneMs({ frames }: Pick<Scene, "frames">): number {
	return frames.reduce((sum, { ms }) => sum + ms, 0);
}
