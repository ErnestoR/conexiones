/**
 * Advance of each bold capital, in em, in San Francisco at 8 px: the widest of
 * the system fonts phones use (Roboto is a tenth narrower), at the size where
 * it is widest. A tile sizes its word from these in CSS, so the text is right
 * in the prerendered page and nothing is measured or resized after load.
 */
const CAPITALS: Readonly<Record<string, number>> = {
	A: 0.758,
	B: 0.719,
	C: 0.767,
	D: 0.773,
	E: 0.647,
	F: 0.623,
	G: 0.786,
	H: 0.809,
	I: 0.344,
	J: 0.626,
	K: 0.735,
	L: 0.62,
	M: 0.932,
	N: 0.793,
	O: 0.812,
	P: 0.699,
	Q: 0.812,
	R: 0.72,
	S: 0.7,
	T: 0.686,
	U: 0.786,
	V: 0.747,
	W: 1.035,
	X: 0.755,
	Y: 0.733,
	Z: 0.701,
};
/** Wider than any digit or punctuation mark. */
const OTHER = 0.8;

/** Letters from which a word is set tight. */
const LONG_WORD = 10;
/** Tailwind's `tracking-tight`, in em per letter. */
const TIGHT = 0.025;

/**
 * How a tile sets an entry: `ems` is the width of its widest word in bold
 * capitals, in em of its font size (an entry wraps at spaces and nowhere else),
 * and `tight` is whether it needs `tracking-tight`.
 */
export function measureEntry(entry: string): { ems: number; tight: boolean } {
	// Accents take no width: É is as wide as E, Ñ as N.
	const words = entry
		.normalize("NFD")
		.replace(/\p{M}/gu, "")
		.toUpperCase()
		.split(/\s+/);
	const tight = words.some((word) => word.length >= LONG_WORD);
	const widths = words.map((word) =>
		[...word].reduce(
			(sum, letter) => sum + (CAPITALS[letter] ?? OTHER) - (tight ? TIGHT : 0),
			0,
		),
	);
	return { ems: Number(Math.max(...widths).toFixed(2)), tight };
}
