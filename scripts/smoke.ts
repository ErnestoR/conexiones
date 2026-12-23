// End-to-end smoke test against the production build, served the way GitHub
// Pages serves it: files under /conexiones/, 404.html for unknown paths.
// Usage: pnpm build && pnpm smoke   (needs `pnpm exec playwright install chromium` once)
import { readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright";

const BASE = "/conexiones";
const ROOT = join(import.meta.dirname, "..", "dist", "client");
const PORT = Number(process.env.PORT ?? 4173);
const ORIGIN = `http://localhost:${PORT}`;
const SCREENSHOT =
	process.env.SCREENSHOT ??
	join(import.meta.dirname, "..", ".context", "tmp", "smoke.png");

const MIME: Record<string, string> = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript",
	".css": "text/css",
	".svg": "image/svg+xml",
	".json": "application/json",
	".png": "image/png",
};

async function fileAt(path: string): Promise<Buffer | null> {
	const full = normalize(join(ROOT, path));
	if (!full.startsWith(ROOT)) return null;
	try {
		return (await stat(full)).isFile() ? await readFile(full) : null;
	} catch {
		return null;
	}
}

const server = createServer(async (req, res) => {
	const url = new URL(req.url ?? "/", ORIGIN);
	const forceFallback = url.searchParams.has("spa");
	if (url.pathname !== BASE && !url.pathname.startsWith(`${BASE}/`)) {
		res.writeHead(404).end("outside base path");
		return;
	}
	const rel = decodeURIComponent(url.pathname.slice(BASE.length)) || "/";
	const candidates = rel.endsWith("/")
		? [`${rel}index.html`]
		: [rel, `${rel}/index.html`, `${rel}.html`];
	for (const candidate of forceFallback ? [] : candidates) {
		const body = await fileAt(candidate);
		if (body) {
			res
				.writeHead(200, {
					"content-type":
						MIME[extname(candidate)] ?? "application/octet-stream",
				})
				.end(body);
			return;
		}
	}
	const fallback = await fileAt("/404.html");
	res
		.writeHead(404, { "content-type": MIME[".html"] })
		.end(fallback ?? "missing 404.html");
});

function expect(condition: unknown, message: string): asserts condition {
	if (!condition) throw new Error(`✖ ${message}`);
}

if (!(await fileAt("/index.html"))) {
	console.error("✖ dist/client/index.html missing. Run `pnpm build` first.");
	process.exit(1);
}

await new Promise<void>((resolve) => server.listen(PORT, resolve));
const browser = await chromium.launch();
try {
	const page = await browser.newPage({
		viewport: { width: 390, height: 844 },
		deviceScaleFactor: 2,
	});
	// Every valid route is prerendered, so 404.html (the SPA shell rendered for `/`)
	// only serves unknown URLs. Hydrating that shell at another URL makes React log a
	// recoverable hydration mismatch (#418) before it re-renders on the client. That one
	// error is tolerated while `expectFallback` is on; anything else fails the run.
	let expectFallback = false;
	page.on("pageerror", (error) => {
		if (expectFallback && /Minified React error #418/.test(error.message))
			return;
		throw error;
	});
	const tiles = page.getByLabel("Tablero").getByRole("button");
	const tile = (word: string) =>
		page.getByLabel("Tablero").getByRole("button", { name: word, exact: true });

	// Daily puzzle renders on the client from the shell.
	const home = await page.goto(`${ORIGIN}${BASE}/`);
	expect(home?.status() === 200, "home should be served");
	await page
		.getByRole("heading", { name: /Rompecabezas de hoy · #\d+/ })
		.waitFor();
	expect((await tiles.count()) === 16, "daily board should show 16 tiles");
	console.log("✔ daily puzzle renders");

	// Prerendered deep link.
	const deep = await page.goto(`${ORIGIN}${BASE}/rompecabezas/902`);
	expect(deep?.status() === 200, "prerendered puzzle page should be served");
	await page.getByRole("heading", { name: "Rompecabezas #902" }).waitFor();
	console.log("✔ prerendered deep link works");

	// SPA fallback: an unknown path gets 404.html and the client router takes over.
	expectFallback = true;
	const missing = await page.goto(`${ORIGIN}${BASE}/rompecabezas/999`);
	expect(
		missing?.status() === 404,
		"unknown puzzle should be served from 404.html",
	);
	await page.getByText("Ese rompecabezas no existe").waitFor();
	const fallback = await page.goto(`${ORIGIN}${BASE}/rompecabezas/901?spa`);
	expect(
		fallback?.status() === 404,
		"forced fallback should come from 404.html",
	);
	await page.getByRole("heading", { name: "Rompecabezas #901" }).waitFor();
	expect(
		(await tiles.count()) === 16,
		"client-routed puzzle should show 16 tiles",
	);
	expectFallback = false;
	console.log("✔ 404.html fallback routes on the client");

	// Play: solve the yellow group, then make a one-away mistake.
	await page.goto(`${ORIGIN}${BASE}/rompecabezas/902`);
	await tiles.first().waitFor();
	for (const word of ["Pluma", "Marcador", "Tiza", "Bolígrafo"])
		await tile(word).click();
	await page.getByRole("button", { name: "Enviar" }).click();
	await page.getByText("Para escribir").waitFor();
	expect(
		(await tiles.count()) === 12,
		"board should shrink to 12 tiles after a solve",
	);
	for (const word of ["Nuez", "Almendra", "Maní", "Pinocho"])
		await tile(word).click();
	await page.getByRole("button", { name: "Enviar" }).click();
	await page.getByText("¡Casi!", { exact: true }).waitFor();
	expect(
		(await page.getByLabel("3 de 4").count()) === 1,
		"one mistake should be spent",
	);
	for (const word of ["Nuez", "Almendra"]) await tile(word).click();
	await page.getByText("¡Casi!", { exact: true }).waitFor({ state: "hidden" });
	const content = await page.locator("main").boundingBox();
	await page.screenshot({
		path: SCREENSHOT,
		clip: {
			x: 0,
			y: 0,
			width: 390,
			height: Math.ceil((content?.y ?? 0) + (content?.height ?? 844)),
		},
	});
	console.log(`✔ mid-game screenshot saved to ${SCREENSHOT}`);

	// Repeated guess is rejected without spending a mistake, and progress survives a reload.
	for (const word of ["Maní", "Pinocho"]) await tile(word).click();
	await page.getByRole("button", { name: "Enviar" }).click();
	await page.getByText("Ya lo intentaste", { exact: true }).waitFor();
	expect(
		(await page.getByLabel("3 de 4").count()) === 1,
		"repeat should not spend a mistake",
	);
	await page.reload();
	await page.getByText("Para escribir").waitFor();
	expect(
		(await tiles.count()) === 12,
		"solved group should persist across reloads",
	);
	expect(
		(await page.getByLabel("3 de 4").count()) === 1,
		"mistakes should persist across reloads",
	);
	console.log("✔ guesses persist in localStorage");

	// Archive reflects progress.
	await page.goto(`${ORIGIN}${BASE}/archivo`);
	await page
		.getByRole("link", { name: /Rompecabezas #902/ })
		.getByText("En curso")
		.waitFor();
	console.log("✔ archive shows progress");

	// Finish the game to reach the end screen and share text.
	await page.goto(`${ORIGIN}${BASE}/rompecabezas/902`);
	await tiles.first().waitFor();
	for (const group of [
		["Nuez", "Almendra", "Maní", "Pistacho"],
		["Caperucita", "Pinocho", "Cenicienta", "Rapunzel"],
		["Pepino", "Colmo", "Palmada", "Alfabeto"],
	]) {
		for (const word of group) await tile(word).click();
		await page.getByRole("button", { name: "Enviar" }).click();
	}
	await page
		.getByRole("dialog")
		.getByRole("heading", { name: "¡Excelente!" })
		.waitFor();
	const grid = await page.getByRole("dialog").locator("pre").innerText();
	expect(
		grid === "🟨🟨🟨🟨\n🟩🟩🟩🟦\n🟩🟩🟩🟩\n🟦🟦🟦🟦\n🟪🟪🟪🟪",
		`share grid should match guesses, got ${grid}`,
	);
	await page
		.getByRole("dialog")
		.getByText("esconden pino, olmo, palma y abeto")
		.waitFor();
	console.log("✔ end screen shows the emoji grid and explanations");
	console.log("✔ smoke passed");
} finally {
	await browser.close();
	server.close();
}
