import { type Puzzle, pictogramLabels } from "../src/data/schema.ts";

/** Longer texts also match when a tool cut them short, from this many characters on. */
const HEAD = 24;

/** As a pattern for `text`, whether it was printed plain, or escaped in a string or a regular expression. */
function pattern(text: string): string {
	return [...text]
		.map((char) =>
			/\s/.test(char)
				? "\\s+"
				: /[\p{L}\p{N}]/u.test(char)
					? char
					: `\\\\*${char.replace(/[\^$\\.*+?()[\]{}|/]/, "\\$&")}`,
		)
		.join("");
}

/**
 * Replaces everything that would spoil a puzzle by where it is in its file, so
 * a public log can quote a failure: a word reads `‹#12 blue word 3›`. A text
 * several puzzles share is named after the first of them.
 */
export function spoilerFilter(
	puzzles: readonly Puzzle[],
): (text: string) => string {
	const places = new Map<string, string>();
	const add = (text: string, place: string) => {
		const key = text.toLowerCase();
		if (!places.has(key)) places.set(key, `‹${place}›`);
	};
	for (const puzzle of puzzles) {
		const labels = pictogramLabels(puzzle);
		for (const group of puzzle.groups) {
			const place = `#${puzzle.id} ${group.difficulty}`;
			group.words.forEach((word, i) => {
				add(word, `${place} word ${i + 1}`);
				if (labels?.[word]) add(labels[word], `${place} label ${i + 1}`);
			});
			add(group.category, `${place} category`);
			add(group.clue, `${place} clue`);
			add(group.explanation, `${place} explanation`);
		}
	}
	// The longest first: a sentence before the words in it.
	const texts = [...places].sort(([a], [b]) => b.length - a.length);
	const bodies = texts.map(([text]) => {
		const chars = [...text];
		const rest = pattern(chars.slice(HEAD).join(""));
		return `(${pattern(chars.slice(0, HEAD).join(""))}${rest && `(?:${rest}|[^\\n]*?(?:…|\\.\\.\\.|$))`})`;
	});
	// An escaped line break ends in a letter, but the word after it starts there.
	const find = new RegExp(
		`(?:(?<![\\p{L}\\p{N}])|(?<=\\\\[nrt]))(?:${bodies.join("|")})(?![\\p{L}\\p{N}])`,
		"gimu",
	);
	return (text) =>
		text
			.normalize("NFC")
			.replace(
				find,
				(_, ...found) => texts[found.findIndex(Boolean)]?.[1] ?? "‹?›",
			);
}
