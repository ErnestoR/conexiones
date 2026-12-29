import {
	type Audience,
	DIFFICULTIES,
	FIRST_DATE,
	type Group,
	isKids,
	type Puzzle,
	type TileKind,
} from "./schema.ts";

/** What joins a group: the first thing that the tutorial teaches is how different it can be. */
export interface GroupKind {
	/** `Sinónimos`: what the tutorial calls it. */
	name: string;
	/** Says how the four entries of this group are an example of it. */
	text: string;
}

/**
 * A board that the tutorial plays by itself. Its puzzle is invented: no group
 * may look like one of a real puzzle, which the tutorial would give away
 * (`demos.test.ts`).
 */
export interface Demo {
	/** Its first misdirection is the guess that the demo gets wrong: three entries of the third group and one of the last. */
	puzzle: Puzzle;
	/** One for each group, in their order. */
	kinds: readonly GroupKind[];
	/** Why the wrong guess looks right. */
	trap: string;
	/** What the sentence calls the one entry of the guess that is of another group. */
	odd: string;
}

type Four = Group["words"];

interface DemoGroup extends GroupKind {
	category: string;
	words: Four;
}

function demo({
	audience,
	words,
	labels,
	groups,
	clue,
	wrong,
	trap,
	odd,
}: {
	audience?: Audience;
	words: readonly string[];
	/** The glyphs' names, on a board of pictures. */
	labels?: Record<string, string>;
	groups: readonly [DemoGroup, DemoGroup, DemoGroup, DemoGroup];
	/** The first tip, about the third group. */
	clue: string;
	/** The last one is the odd one. */
	wrong: Four;
	trap: string;
	odd: string;
}): Demo {
	const group = (i: 0 | 1 | 2 | 3): Group => ({
		difficulty: DIFFICULTIES[i],
		category: groups[i].category,
		words: groups[i].words,
		clue: i === 2 ? clue : "",
		// The demo has no end screen.
		mechanic: "",
		explanation: "",
	});
	const puzzle = {
		id: 1,
		language: "es-MX",
		audience,
		difficulty: audience || !labels ? ("easy" as const) : ("medium" as const),
		date: FIRST_DATE,
		words: [...words],
		groups: [group(0), group(1), group(2), group(3)] as Puzzle["groups"],
		misdirections: [
			{
				apparentCategory: trap,
				words: wrong,
				type: "near-miss",
				explanation: "",
			},
		],
		validation: {
			uniqueWords: 16,
			alternativeCompleteSolutionsFound: 0,
			confidence: 1,
			editorialNotes: "demostración",
		},
	};
	return {
		puzzle: labels
			? { ...puzzle, tiles: "pictogram", labels }
			: { ...puzzle, tiles: "text" },
		kinds: groups.map(({ name, text }) => ({ name, text })),
		trap,
		odd,
	};
}

const WORDS = demo({
	words: [
		...["Charlar", "Rato", "Norte", "Semana"],
		...["Sur", "Familia", "Conversar", "Cero"],
		...["Noche", "Hablar", "Pero", "Este"],
		...["Oro", "Oeste", "Tarde", "Dialogar"],
	],
	groups: [
		{
			name: "Cosas del mismo tipo",
			category: "Puntos cardinales",
			words: ["Norte", "Sur", "Este", "Oeste"],
			text: "Norte, sur, este y oeste son puntos cardinales.",
		},
		{
			name: "Sinónimos",
			category: "Platicar",
			words: ["Hablar", "Charlar", "Conversar", "Dialogar"],
			text: "Hablar, charlar, conversar y dialogar quieren decir lo mismo.",
		},
		{
			name: "Completan una frase",
			category: "Toda la ___",
			words: ["Noche", "Semana", "Tarde", "Familia"],
			text: "Toda la noche, la semana, la tarde, la familia.",
		},
		{
			name: "Juego de palabras",
			category: "Con una letra más son animales",
			words: ["Rato", "Oro", "Cero", "Pero"],
			text: "Con una letra más son animales: ratón, loro, cerdo y perro.",
		},
	],
	clue: "Dos palabras cortas van antes de cada una.",
	wrong: ["Noche", "Semana", "Tarde", "Rato"],
	trap: "Las cuatro hablan de tiempo.",
	odd: "«Rato»",
});

const CLOCKS: Four = ["⏰", "⌚", "⏳", "🕰"];
const CLOCK_NAMES = {
	"⏰": "despertador",
	"⌚": "reloj de pulsera",
	"⏳": "reloj de arena",
	"🕰": "reloj de mesa",
};

const PICTURES = demo({
	words: [
		...["🐘", "🌽", "⏳", "🍎"],
		...["🥜", "🕰", "🪟", "⚓"],
		...["⏰", "🐸", "🚚", "🍄"],
		...["🔔", "🥥", "⌚", "🪨"],
	],
	labels: {
		...CLOCK_NAMES,
		"🐘": "elefante",
		"🚚": "camión",
		"🪨": "roca",
		"⚓": "ancla",
		"🌽": "elote",
		"🥜": "cacahuate",
		"🍄": "champiñón",
		"🥥": "coco",
		"🔔": "campana",
		"🪟": "ventana",
		"🍎": "manzana",
		"🐸": "rana",
	},
	groups: [
		{
			name: "Cosas del mismo tipo",
			category: "Relojes",
			words: CLOCKS,
			text: "Un despertador, uno de pulsera, uno de arena y uno de mesa: son relojes.",
		},
		{
			name: "Se parecen en algo",
			category: "Pesan mucho",
			words: ["🐘", "🚚", "🪨", "⚓"],
			text: "Un elefante, un camión, una roca y un ancla pesan mucho.",
		},
		{
			name: "Completan una frase",
			category: "Crema de ___",
			words: ["🌽", "🥜", "🍄", "🥥"],
			text: "Crema de elote, de cacahuate, de champiñón, de coco.",
		},
		{
			name: "Juego con los nombres",
			category: "Terminan en «ana»",
			words: ["🔔", "🪟", "🍎", "🐸"],
			text: "Campana, ventana, manzana y rana terminan igual.",
		},
	],
	clue: "Antes de sus nombres va siempre lo mismo.",
	wrong: ["🌽", "🥜", "🥥", "🍎"],
	trap: "Las cuatro son de comer.",
	odd: "la manzana",
});

const KIDS_WORDS = demo({
	audience: "kids",
	words: [
		...["Rey", "Cinco", "Grande", "Jugar"],
		...["Correr", "Gigante", "Dos", "Torre"],
		...["Seis", "Reina", "Platicar", "Chico"],
		...["Mediano", "Descansar", "Dragón", "Tres"],
	],
	groups: [
		{
			name: "Cosas del mismo tipo",
			category: "Números",
			words: ["Dos", "Tres", "Cinco", "Seis"],
			text: "Son números.",
		},
		{
			name: "Cosas que haces",
			category: "En el recreo",
			words: ["Jugar", "Correr", "Platicar", "Descansar"],
			text: "Eso haces en el recreo.",
		},
		{
			name: "Cosas del mismo lugar",
			category: "En un castillo",
			words: ["Rey", "Reina", "Dragón", "Torre"],
			text: "Están en un castillo.",
		},
		{
			name: "Dicen cómo es algo",
			category: "Tamaños",
			words: ["Chico", "Mediano", "Grande", "Gigante"],
			text: "Son tamaños.",
		},
	],
	clue: "Es una casa enorme.",
	wrong: ["Rey", "Reina", "Dragón", "Gigante"],
	trap: "Todas son de un cuento.",
	odd: "«Gigante»",
});

const KIDS_PICTURES = demo({
	audience: "kids",
	words: [
		...["🪁", "🍞", "⏳", "🐜"],
		...["⏰", "🥕", "🍿", "🚩"],
		...["🌹", "🕰", "☁", "🥔"],
		...["🪱", "⛵", "⌚", "🍫"],
	],
	labels: {
		...CLOCK_NAMES,
		"🪁": "papalote",
		"☁": "nube",
		"⛵": "velero",
		"🚩": "bandera",
		"🍿": "palomitas",
		"🍞": "pan",
		"🍫": "chocolate",
		"🌹": "rosa",
		"🥕": "zanahoria",
		"🥔": "papa",
		"🪱": "lombriz",
		"🐜": "hormiga",
	},
	groups: [
		{
			name: "Cosas del mismo tipo",
			category: "Relojes",
			words: CLOCKS,
			text: "Son relojes.",
		},
		{
			name: "Les pasa lo mismo",
			category: "El viento los mueve",
			words: ["🪁", "☁", "⛵", "🚩"],
			text: "El viento los mueve.",
		},
		{
			name: "Se parecen en algo",
			category: "Huelen rico",
			words: ["🍿", "🍞", "🍫", "🌹"],
			text: "Huelen rico.",
		},
		{
			name: "Cosas del mismo lugar",
			category: "Bajo la tierra",
			words: ["🥕", "🥔", "🪱", "🐜"],
			text: "Están bajo la tierra.",
		},
	],
	clue: "Acércales la nariz.",
	wrong: ["🍿", "🍞", "🍫", "🥕"],
	trap: "Todos se comen.",
	odd: "la zanahoria",
});

export const DEMOS: Record<"ordinary" | "kids", Record<TileKind, Demo>> = {
	ordinary: { text: WORDS, pictogram: PICTURES },
	kids: { text: KIDS_WORDS, pictogram: KIDS_PICTURES },
};

/** The demo that is like a puzzle: with words or with pictures, and simpler for children. */
export function demoFor(puzzle: Pick<Puzzle, "audience" | "tiles">): Demo {
	return DEMOS[isKids(puzzle) ? "kids" : "ordinary"][puzzle.tiles];
}
