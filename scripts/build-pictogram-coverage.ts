// Writes src/data/pictogram-coverage.json: every code point the shipped Noto
// Emoji font maps in its cmap, as sorted hex ranges, plus the font version it
// was read from. Run it once after upgrading @fontsource-variable/noto-emoji:
//   node scripts/build-pictogram-coverage.ts
// `pnpm test` fails when the recorded version and the installed one differ.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { create as createFont } from "fontkit";

const packageDir = dirname(
	fileURLToPath(
		import.meta.resolve("@fontsource-variable/noto-emoji/package.json"),
	),
);
const { name, version } = JSON.parse(
	readFileSync(join(packageDir, "package.json"), "utf8"),
) as { name: string; version: string };
const filesDir = join(packageDir, "files");
const chunks = readdirSync(filesDir)
	.filter((file) => file.endsWith(".woff2"))
	.sort();

const codePoints = new Set<number>();
for (const chunk of chunks) {
	const font = createFont(readFileSync(join(filesDir, chunk)));
	if (!("characterSet" in font)) throw new Error(`${chunk} is a collection`);
	for (const codePoint of font.characterSet) codePoints.add(codePoint);
}

const sorted = [...codePoints].sort((a, b) => a - b);
const ranges: string[] = [];
let start = sorted[0];
let previous = sorted[0];
const hex = (value: number) =>
	value.toString(16).toUpperCase().padStart(4, "0");
const flush = () => {
	if (start === undefined || previous === undefined) return;
	ranges.push(
		start === previous ? hex(start) : `${hex(start)}-${hex(previous)}`,
	);
};
for (const codePoint of sorted.slice(1)) {
	if (previous !== undefined && codePoint === previous + 1) {
		previous = codePoint;
		continue;
	}
	flush();
	start = codePoint;
	previous = codePoint;
}
flush();

const out = join(
	import.meta.dirname,
	"..",
	"src",
	"data",
	"pictogram-coverage.json",
);
writeFileSync(
	out,
	`${JSON.stringify({ font: name, version, files: chunks.length, codePoints: sorted.length, ranges }, null, "\t")}\n`,
);
console.log(
	`✔ ${sorted.length} code points in ${ranges.length} ranges from ${chunks.length} files of ${name}@${version} -> ${out}`,
);
