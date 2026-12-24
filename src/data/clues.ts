/**
 * What a group's clue, its first tip, may not say. This file imports nothing:
 * the generator in tools/puzzle-pipeline checks the clues it writes with it, so
 * there is one set of rules.
 */

/** One short sentence: three lines at most on the narrowest phone. */
export const MAX_CLUE_LENGTH = 90;

/** Words that tell nothing by themselves, without accents: grammar, helper verbs, and what any category could say. */
const COMMON = new Set(
	`a al algo alguien algun alguna algunas algunos ante antes asi aun aunque bajo bien cada casi como con contra
	cual cuales cualquier cuando cuanto de del desde donde dos e el ella ellas ellos en entre era eran eres es esa
	esas ese eso esos esta estan estar estas este esto estos fue ha hace hacen hacer han hasta hay la las le les lo
	los mas me mi mis misma mismas mismo mismos mucha muchas mucho muchos muy nada ni no nos o otra otras otro otros
	para pero poco por porque puede pueden puedes que quien quienes se sea sean ser si siempre sin sobre solo solos
	son su sus tal tambien tan tanto te tener ti tiene tienen tienes toda todas todo todos tu tus un una unas uno
	unos va van vas y ya yo cosa cosas palabra palabras tipo tipos clase clases`.split(
		/\s+/,
	),
);

interface Word {
	/** As it is written. */
	text: string;
	/** Lowercase and without accents. */
	key: string;
}

function wordsOf(text: string): Word[] {
	return (text.normalize("NFC").match(/[\p{L}\p{N}]+/gu) ?? []).map((word) => ({
		text: word,
		key: word.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase(),
	}));
}

/** What is left of a word without its plural and gender endings, in each way it can be read: `flores` is also `flore` and `flor`. */
function forms(key: string): string[] {
	const numbers = [
		key,
		key.replace(/ces$/, "z"),
		key.replace(/s$/, ""),
		key.replace(/es$/, ""),
	].filter((form) => form.length >= 2);
	const genders = numbers
		.map((form) => form.replace(/[aeo]$/, ""))
		.filter((form) => form.length >= 3);
	return [...numbers, ...genders];
}

/** Plural or gender variants (`perra`, `perros`), or words built on one long root (`cocina`, `cocinar`, `cocinero`). */
function related(a: string, b: string): boolean {
	const others = forms(b);
	if (forms(a).some((form) => others.includes(form))) return true;
	let shared = 0;
	while (shared < a.length && a[shared] === b[shared]) shared++;
	return shared >= 5 && Math.max(a.length, b.length) - shared <= 3;
}

/**
 * Everything wrong with a clue, as text that follows «the clue …»; empty when
 * it is fine. `entries` are the group's words, or the glyphs' names on a
 * pictogram puzzle.
 */
export function clueIssues(
	clue: string,
	group: { category: string; entries: readonly string[] },
): string[] {
	const issues: string[] = [];
	if (clue.trim() === "") return ["is empty"];
	if (clue.length > MAX_CLUE_LENGTH)
		issues.push(
			`has ${clue.length} characters; at most ${MAX_CLUE_LENGTH} fit`,
		);
	const said = wordsOf(clue);
	const forbid = (source: string, what: string) => {
		const own = wordsOf(source);
		// A single word is the whole answer, however common it is.
		const telling =
			own.length === 1 ? own : own.filter(({ key }) => !COMMON.has(key));
		for (const { key } of telling) {
			const found = said.find(
				(word) =>
					word.key === key ||
					(!COMMON.has(word.key) && !COMMON.has(key) && related(word.key, key)),
			);
			if (found)
				issues.push(
					`says "${found.text}", which gives away ${what} "${source}"`,
				);
		}
	};
	for (const entry of group.entries) forbid(entry, "the word");
	forbid(group.category, "the category");
	return issues;
}
