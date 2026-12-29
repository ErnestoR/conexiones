// Draws the app's icon, a C for Conexiones made of the four groups, and writes
// every size of it to public/: favicon.svg and icons/*.png. Run it after
// changing the drawing (it needs Playwright's Chromium, like `pnpm smoke`):
//   pnpm build:icons
// `pnpm test` fails while the files are out of date.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const PUBLIC_DIR = join(import.meta.dirname, "..", "public");

/** Tailwind's stone-900, the dark page's background: the group colors stand out on it over any wallpaper. */
export const BACKGROUND = "#1c1917";
/** The solved bars' colors (`DIFFICULTY_CLASSES`) in sRGB, in their order from top to bottom. */
const COLORS = ["#ffd230", "#9ae600", "#74d4ff", "#f4a8ff"];

/** The PNG files and their side in pixels. */
export const PNG_ICONS = {
	"icon-192.png": 192,
	"icon-512.png": 512,
	/** iOS shows this one, and rounds its corners itself. */
	"apple-touch-icon.png": 180,
};

const CENTER = { x: 53, y: 50 };
const OUTER = 34;
const INNER = 15;
/** Half the angle of the C's mouth, and of the space between two pieces, in degrees. */
const MOUTH = 45;
const GAP = 5;
/** Radius of the pieces' corners: they are drawn this much smaller and outlined. */
const CORNER = 2;

/**
 * Farthest the drawing gets from the middle of the icon. Android may cut an
 * icon down to a circle with a radius of 40, so one drawing serves as both the
 * plain and the maskable icon.
 */
export const REACH = OUTER + Math.abs(CENTER.x - 50);

function point(radius: number, degrees: number): string {
	const angle = (degrees * Math.PI) / 180;
	const x = CENTER.x + radius * Math.cos(angle);
	const y = CENTER.y + radius * Math.sin(angle);
	return `${x.toFixed(2)} ${y.toFixed(2)}`;
}

/** One piece of the ring, counterclockwise from the angle `from`. */
function piece(color: string, from: number, sweep: number): string {
	const outer = OUTER - CORNER;
	const inner = INNER + CORNER;
	// The same corner takes a wider angle near the center.
	const cut = (radius: number) => (CORNER / radius) * (180 / Math.PI);
	const [a, b] = [from - cut(outer), from - sweep + cut(outer)];
	const [c, d] = [from - sweep + cut(inner), from - cut(inner)];
	return `<path d="M${point(outer, a)}A${outer} ${outer} 0 0 0 ${point(outer, b)}L${point(inner, c)}A${inner} ${inner} 0 0 1 ${point(inner, d)}Z" fill="${color}" stroke="${color}" stroke-linejoin="round" stroke-width="${2 * CORNER}"/>`;
}

/** The icon as SVG. `corner` rounds the background, for the places that show the file as it is. */
export function iconSvg(corner = 0): string {
	const pitch = (360 - 2 * MOUTH + GAP) / COLORS.length;
	const pieces = COLORS.map((color, i) =>
		piece(color, -MOUTH - i * pitch, pitch - GAP),
	);
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><title>Conexiones</title><rect width="100" height="100" rx="${corner}" fill="${BACKGROUND}"/>${pieces.join("")}</svg>\n`;
}

export const FAVICON = iconSvg(22);

if (import.meta.main) {
	const { openBrowser } = await import("./silent-browser.ts");
	writeFileSync(join(PUBLIC_DIR, "favicon.svg"), FAVICON);
	mkdirSync(join(PUBLIC_DIR, "icons"), { recursive: true });
	const browser = await openBrowser("chromium");
	for (const [name, side] of Object.entries(PNG_ICONS)) {
		const page = await browser.newPage({
			viewport: { width: side, height: side },
		});
		await page.setContent(
			`<style>body{margin:0}svg{display:block}</style>${iconSvg()}`,
		);
		await page.screenshot({ path: join(PUBLIC_DIR, "icons", name) });
		await page.close();
	}
	await browser.close();
	console.log(`✔ favicon.svg and ${Object.keys(PNG_ICONS).length} PNG icons`);
}
