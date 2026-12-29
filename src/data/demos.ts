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
}: {
	audience?: Audience;
	words: readonly string[];
	/** The glyphs' names, on a board of pictures. */
	labels?: Record<string, string>;
	groups: readonly [DemoGroup, DemoGroup, DemoGroup, DemoGroup];
	/** The first tip, about the third group. */
	clue: string;
	wrong: Four;
	trap: string;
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
	};
}

const WORDS = demo({
	words: [
		...["Bello", "Rato", "Trenza", "Semana"],
		...["Chongo", "Familia", "Precioso", "Cero"],
		...["Noche", "Lindo", "Pero", "Fleco"],
		...["Oro", "Coleta", "Tarde", "Hermoso"],
	],
	groups: [
		{
			name: "Cosas del mismo tipo",
			category: "Peinados",
			words: ["Trenza", "Chongo", "Fleco", "Coleta"],
			text: "Trenza, chongo, fleco y coleta son peinados.",
		},
		{
			name: "Sinónimos",
			category: "Bonito",
			words: ["Lindo", "Bello", "Hermoso", "Precioso"],
			text: "Lindo, bello, hermoso y precioso quieren decir lo mismo.",
		},
		{
			name: "Completan una frase",
			category: "Toda la ___",
			words: ["Noche", "Semana", "Tarde", "Familia"],
			text: "Toda la noche, toda la semana, toda la tarde, toda la familia.",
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
});

const FACES: Four = ["😀", "😢", "😡", "😴"];
const FACE_NAMES = {
	"😀": "carita feliz",
	"😢": "carita triste",
	"😡": "carita enojada",
	"😴": "carita dormida",
};

const PICTURES = demo({
	words: [
		...["🐘", "🌽", "😢", "🍎"],
		...["🥜", "😴", "🪟", "⚓"],
		...["😀", "🐸", "🚚", "🍄"],
		...["🔔", "🥥", "😡", "🪨"],
	],
	labels: {
		...FACE_NAMES,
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
			category: "Caritas",
			words: FACES,
			text: "Una feliz, una triste, una enojada y una dormida: son caritas.",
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
			text: "Dos, tres, cinco y seis son números.",
		},
		{
			name: "Cosas que haces",
			category: "En el recreo",
			words: ["Jugar", "Correr", "Platicar", "Descansar"],
			text: "Jugar, correr, platicar y descansar: eso haces en el recreo.",
		},
		{
			name: "Cosas del mismo lugar",
			category: "En un castillo",
			words: ["Rey", "Reina", "Dragón", "Torre"],
			text: "El rey, la reina, el dragón y la torre están en un castillo.",
		},
		{
			name: "Dicen cómo es algo",
			category: "Tamaños",
			words: ["Chico", "Mediano", "Grande", "Gigante"],
			text: "Chico, mediano, grande y gigante son tamaños.",
		},
	],
	clue: "Piensa en una casa enorme, de hace muchos años.",
	wrong: ["Rey", "Reina", "Dragón", "Gigante"],
	trap: "Las cuatro son de un cuento.",
});

const KIDS_PICTURES = demo({
	audience: "kids",
	words: [
		...["🐎", "📖", "😡", "🐻"],
		...["😀", "🌲", "🐇", "🎁"],
		...["🦅", "😴", "🚪", "🍄"],
		...["🦉", "☂", "😢", "🚀"],
	],
	labels: {
		...FACE_NAMES,
		"🚪": "puerta",
		"🎁": "regalo",
		"📖": "libro",
		"☂": "paraguas",
		"🐎": "caballo",
		"🐇": "conejo",
		"🦅": "águila",
		"🚀": "cohete",
		"🌲": "árbol",
		"🍄": "hongo",
		"🦉": "búho",
		"🐻": "oso",
	},
	groups: [
		{
			name: "Cosas del mismo tipo",
			category: "Caritas",
			words: FACES,
			text: "Una feliz, una triste, una enojada y una dormida: son caritas.",
		},
		{
			name: "Hacen lo mismo",
			category: "Se abren",
			words: ["🚪", "🎁", "📖", "☂"],
			text: "La puerta, el regalo, el libro y el paraguas se abren.",
		},
		{
			name: "Se parecen en algo",
			category: "Son rápidos",
			words: ["🐎", "🐇", "🦅", "🚀"],
			text: "El caballo, el conejo, el águila y el cohete son rápidos.",
		},
		{
			name: "Cosas del mismo lugar",
			category: "En el bosque",
			words: ["🌲", "🍄", "🦉", "🐻"],
			text: "El árbol, el hongo, el búho y el oso están en el bosque.",
		},
	],
	clue: "Ganarían una carrera.",
	wrong: ["🐎", "🐇", "🦅", "🐻"],
	trap: "Los cuatro son animales.",
});

export const DEMOS: Record<"ordinary" | "kids", Record<TileKind, Demo>> = {
	ordinary: { text: WORDS, pictogram: PICTURES },
	kids: { text: KIDS_WORDS, pictogram: KIDS_PICTURES },
};

/** The demo that is like a puzzle: with words or with pictures, and simpler for children. */
export function demoFor(puzzle: Pick<Puzzle, "audience" | "tiles">): Demo {
	return DEMOS[isKids(puzzle) ? "kids" : "ordinary"][puzzle.tiles];
}
