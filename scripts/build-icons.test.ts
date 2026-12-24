import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import config from "../vite.config";
import {
	BACKGROUND,
	FAVICON,
	PNG_ICONS,
	PUBLIC_DIR,
	REACH,
} from "./build-icons";

const manifest = JSON.parse(
	readFileSync(join(PUBLIC_DIR, "manifest.webmanifest"), "utf8"),
);

/** Width and height in a PNG's header. */
function sizeOf(file: string): [number, number] {
	const png = readFileSync(join(PUBLIC_DIR, file));
	return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

describe("app icon", () => {
	it("is what the script draws (`pnpm build:icons` rewrites it)", () => {
		expect(readFileSync(join(PUBLIC_DIR, "favicon.svg"), "utf8")).toBe(FAVICON);
		for (const [name, side] of Object.entries(PNG_ICONS))
			expect(sizeOf(`icons/${name}`)).toEqual([side, side]);
	});

	it("fits the circle that every Android mask leaves whole", () => {
		expect(REACH).toBeLessThanOrEqual(40);
	});
});

describe("web app manifest", () => {
	it("installs the site under its base path, opening on the daily puzzle", () => {
		const { base } = config as { base: string };
		expect(manifest).toMatchObject({
			id: base,
			start_url: base,
			scope: base,
			display: "standalone",
		});
	});

	it("names icons that exist, in the sizes Chrome asks for, plain and maskable", () => {
		for (const { src, sizes } of manifest.icons)
			expect(sizeOf(src).join("x")).toBe(sizes);
		for (const purpose of ["any", "maskable"])
			expect(
				manifest.icons
					.filter((icon: { purpose: string }) => icon.purpose === purpose)
					.map((icon: { sizes: string }) => icon.sizes),
			).toEqual(["192x192", "512x512"]);
	});

	it("opens on the icon's own background", () => {
		expect(manifest.background_color).toBe(BACKGROUND);
	});
});
