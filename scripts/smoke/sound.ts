import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Browser, Locator, Page } from "playwright";
import type { Puzzle } from "../../src/data/schema.ts";
import { BASE } from "../pages-server.ts";
import {
	boxOf,
	EVIDENCE_DIR,
	expect,
	ORIGIN,
	PHONE,
	sleep,
	until,
	watched,
} from "./shared/basics.ts";
import { untilFocusOn } from "./shared/focus.ts";
import {
	type AudioWindow,
	expectSounds,
	recordAudio,
	solveAll,
	untilPlayed,
} from "./shared/game.ts";
import { openMenu, soundItem, tapSound } from "./shared/menu-and-tutorial.ts";
import { other, puzzle, savedGame } from "./shared/puzzles.ts";
import { kidsIcon } from "./shared/sites.ts";

/** What `pnpm smoke sound` runs, in this order. */
export const JOURNEYS = [
	winSoundJourney,
	soundInMenuJourney,
	brokenAudioJourney,
	soundSwitchLayoutJourney,
	winSoundRender,
];

/** The one of the end screen. */
function soundSwitch(scope: Page | Locator): Locator {
	return scope.getByRole("switch", { name: "Sonido al ganar", exact: true });
}

/** One switch for the win sound: when it plays, when it does not, and that the choice is kept. Reduced motion does not mute it. */
async function winSoundJourney(browser: Browser) {
	const context = await browser.newContext({
		viewport: PHONE,
		reducedMotion: "reduce",
	});
	await context.addInitScript(recordAudio);
	const page = await context.newPage();
	page.on("pageerror", (error) => {
		throw error;
	});
	const dialog = page.getByRole("dialog");
	const open = async (p: Puzzle) => {
		await page.goto(`${ORIGIN}${BASE}/rompecabezas/${p.id}`);
		await page.getByLabel("Tablero").waitFor();
	};
	const expectSwitch = async (on: boolean, when: string) => {
		for (const each of await soundSwitch(page).all())
			expect(
				(await each.getAttribute("aria-checked")) === String(on),
				`the switch should be ${on ? "on" : "off"} ${when}`,
			);
	};
	/** Long enough for a sound that should not play to give itself away. */
	const listen = () => sleep(400);

	await open(puzzle);
	await expectSwitch(true, "on a first visit");
	await solveAll(page, puzzle);
	await dialog.waitFor();
	await untilPlayed(page);
	await listen();
	await expectSounds(page, 1, "a win under reduced motion");
	await until(
		page,
		() =>
			(window as unknown as AudioWindow).audioLog.contexts.every(
				(c) => c.state === "closed",
			),
		"the audio device to be given back after the sound",
	);

	await page.reload();
	await dialog.waitFor();
	await listen();
	await expectSounds(page, 0, "reloading a solved puzzle");

	// Off from the end screen; it stays off after a reload and on another puzzle.
	await soundSwitch(dialog).click();
	await expectSwitch(false, "after turning it off");
	await page.reload();
	await dialog.waitFor();
	await until(
		page,
		() =>
			document
				.querySelector('dialog [role="switch"]')
				?.getAttribute("aria-checked") === "false",
		"the switch to stay off after a reload",
	);
	await listen();
	await expectSounds(page, 0, "turning the sound off");
	if (other !== puzzle) {
		await open(other);
		await solveAll(page, other);
		await dialog.waitFor();
		await listen();
		await expectSounds(page, 0, "a win with the sound off");
	}

	// On again, from the menu and with the keyboard: it plays as a sample, once.
	await dialog.getByRole("button", { name: "Ver tablero" }).click();
	await openMenu(page);
	await untilFocusOn(soundItem(page), "when the menu opens");
	await page.keyboard.press("Space");
	await soundItem(page)
		.and(page.getByRole("menuitemcheckbox", { checked: true }))
		.waitFor();
	await page.keyboard.press("Escape");
	await untilPlayed(page);
	await listen();
	await expectSounds(page, 1, "turning the sound on");
	await page.reload();
	await dialog.waitFor();
	await listen();
	await expectSwitch(true, "after a reload");
	await expectSounds(page, 0, "reloading with the sound on");
	await dialog
		.getByRole("list", { name: "Intentos" })
		.getByRole("listitem")
		.first()
		.waitFor();
	console.log(
		"✔ the win sound plays once on a win and as the switch's sample, never on a reload or with the switch off",
	);
	await context.close();
}

/** The menu of every page has the sound's switch. One tap turns it over, for both sections, and a reload keeps it. */
async function soundInMenuJourney(browser: Browser) {
	const context = await browser.newContext({
		viewport: PHONE,
		reducedMotion: "reduce",
	});
	await context.addInitScript(recordAudio);
	const page = watched(await context.newPage());
	/** Waits for that state in the menu of a page, leaves it open, and returns what the icon shows next to the speaker. */
	const drawing = async (on: boolean, where: string, tab = page) => {
		await openMenu(tab);
		await soundItem(tab)
			.and(tab.getByRole("menuitemcheckbox", { checked: on }))
			.waitFor({ timeout: 5000 });
		expect(
			(await soundSwitch(tab).count()) === 0,
			`the menu should have the only switch ${where}`,
		);
		return soundItem(tab).locator("path").nth(1).getAttribute("d");
	};
	const urls = [
		"/",
		`/rompecabezas/${puzzle.id}`,
		"/archivo",
		"/ninos/dias",
		"/ninos",
	];
	for (const url of urls) {
		await page.goto(`${ORIGIN}${BASE}${url}`);
		await drawing(true, `on ${url}`);
	}

	// Off in the kids section: off in the ordinary game too, there and after a reload.
	const waves = await drawing(true, "before a tap");
	await soundItem(page).click();
	const cross = await drawing(false, "after a tap, with the menu still open,");
	expect(waves !== cross, "the icon should show whether the sound is on");
	await page.keyboard.press("Escape");
	await page
		.getByRole("banner")
		.getByRole("link", { name: "Conexiones" })
		.click();
	await page.getByLabel("Tablero").waitFor();
	await drawing(false, "in the ordinary game");
	await page.reload();
	await page.getByLabel("Tablero").waitFor();
	expect(
		(await drawing(false, "after a reload")) === cross,
		"the icon should be crossed out after a reload",
	);
	await expectSounds(page, 0, "turning the sound off");

	// And on again from there, with its sample.
	await soundItem(page).click();
	await drawing(true, "after another tap");
	await untilPlayed(page);
	await page.keyboard.press("Escape");
	await kidsIcon(page).click();
	await page
		.getByRole("banner")
		.getByRole("link", { name: "Días", exact: true })
		.waitFor();
	await drawing(true, "back in the kids section");
	await expectSounds(page, 1, "turning the sound on in the menu");
	await page.reload();
	await drawing(true, "after a reload with the sound on");
	await expectSounds(page, 0, "a reload with the sound on");

	// Another open tab follows without a reload: a win there stays quiet.
	const tab = watched(await context.newPage());
	await tab.goto(`${ORIGIN}${BASE}/rompecabezas/${puzzle.id}`);
	await tab.getByLabel("Tablero").waitFor();
	await drawing(true, "in another tab", tab);
	await soundItem(page).click();
	await drawing(false, "in another tab that was open", tab);
	await tab.keyboard.press("Escape");
	await solveAll(tab, puzzle);
	await tab.getByRole("dialog").waitFor();
	await sleep(400);
	await expectSounds(tab, 0, "a win after another tab turned the sound off");
	console.log(
		`✔ the sound switch is in the menu of every page (${urls.length}), one for both sections`,
	);
	await context.close();
}

/** A browser without audio, or that refuses it, plays the whole game with a clean console. */
async function brokenAudioJourney(browser: Browser) {
	const breakages: [string, () => void][] = [
		[
			"no Web Audio",
			() => {
				Reflect.deleteProperty(window, "AudioContext");
			},
		],
		[
			"no audio device",
			() => {
				window.AudioContext = class extends AudioContext {
					constructor() {
						super();
						throw new DOMException("no device", "NotSupportedError");
					}
				};
			},
		],
		[
			"audio refused",
			() => {
				AudioContext.prototype.resume = () =>
					Promise.reject(new DOMException("refused", "NotAllowedError"));
			},
		],
	];
	for (const [what, breakAudio] of breakages) {
		const context = await browser.newContext({
			viewport: PHONE,
			reducedMotion: "reduce",
			// Blocking the worker would write to the console, which has to stay clean here.
			serviceWorkers: "allow",
		});
		await context.addInitScript(breakAudio);
		const page = await context.newPage();
		const errors: string[] = [];
		page.on("pageerror", (error) => errors.push(error.message));
		page.on("console", (message) => {
			if (["error", "warning"].includes(message.type()))
				errors.push(message.text());
		});
		await page.goto(`${ORIGIN}${BASE}/rompecabezas/${puzzle.id}`);
		await page.getByLabel("Tablero").waitFor();
		await tapSound(page);
		await tapSound(page);
		await solveAll(page, puzzle);
		await page
			.getByRole("dialog")
			.getByRole("heading", { name: "¡Perfecto!" })
			.waitFor();
		await sleep(200);
		expect(
			errors.length === 0,
			`a win with ${what} should leave the console clean, got ${errors.join(" / ")}`,
		);
		await context.close();
	}
	console.log(
		`✔ the game plays on without audio (${breakages.map(([what]) => what).join(", ")})`,
	);
}

/** At 320 px the end screen's switch is easy to tap, on the screen and clear of the longest title. */
async function soundSwitchLayoutJourney(browser: Browser) {
	const context = await browser.newContext({
		viewport: { width: 320, height: 640 },
		deviceScaleFactor: 2,
		// The dialog grows as it opens, and with it the switch.
		reducedMotion: "reduce",
	});
	const page = await context.newPage();
	await page.addInitScript(
		([key, value]) => localStorage.setItem(key, value),
		savedGame(puzzle, "lost")[0] as [string, string],
	);
	await page.goto(`${ORIGIN}${BASE}/rompecabezas/${puzzle.id}`);
	const dialog = page.getByRole("dialog");
	await dialog.waitFor();
	const own = await boxOf(soundSwitch(dialog));
	expect(
		own.width >= 44 && own.height >= 44,
		`the switch should be at least 44px, got ${own.width}x${own.height}`,
	);
	// The text itself, not its box, which spans the whole dialog.
	const title = await dialog
		.getByRole("heading", { level: 2 })
		.evaluate((el) => {
			const range = document.createRange();
			range.selectNodeContents(el);
			return range.getBoundingClientRect().right;
		});
	expect(
		own.x >= title && own.x + own.width <= 320,
		`the switch should sit right of the title and on the screen, got ${title} | ${own.x}-${own.x + own.width}`,
	);
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= window.innerWidth,
		),
		"the switch should not make the page scroll sideways",
	);
	console.log("✔ the sound switch fits the end screen at 320px");
	await context.close();
}

/** Renders the sound the build ships, with its own code, into samples: it must not clip, startle or drag on. Also saves it as a WAV. */
async function winSoundRender(browser: Browser) {
	const RATE = 48_000;
	const context = await browser.newContext({ viewport: PHONE });
	await context.addInitScript((rate) => {
		// The page schedules into an offline context instead of the speakers.
		const offline = new OfflineAudioContext(1, rate * 3, rate);
		offline.resume = () => Promise.resolve();
		Object.assign(offline, { close: () => Promise.resolve() });
		Object.assign(window, {
			offline,
			AudioContext: function OfflineStandIn() {
				return offline;
			},
		});
	}, RATE);
	const page = await context.newPage();
	await page.goto(`${ORIGIN}${BASE}/rompecabezas/${puzzle.id}`);
	await page.getByLabel("Tablero").waitFor();
	await openMenu(page);
	const encoded = await page.evaluate(async () => {
		const { offline } = window as unknown as { offline: OfflineAudioContext };
		// Every source must be scheduled before rendering starts.
		const scheduled = new Promise<void>((resolve) => {
			const start = OscillatorNode.prototype.start;
			OscillatorNode.prototype.start = function (when) {
				start.call(this, when);
				setTimeout(resolve, 50);
			};
		});
		const button = document.querySelector<HTMLElement>(
			'[role="menuitemcheckbox"]',
		);
		while (button?.getAttribute("aria-checked") !== "false") {
			button?.click();
			await new Promise((resolve) => setTimeout(resolve, 50));
		}
		button.click();
		await scheduled;
		const samples = (await offline.startRendering()).getChannelData(0);
		let binary = "";
		for (const byte of new Uint8Array(samples.buffer))
			binary += String.fromCharCode(byte);
		return btoa(binary);
	});
	await context.close();
	const bytes = new Uint8Array(Buffer.from(encoded, "base64"));
	const samples = new Float32Array(bytes.buffer);

	const peakIn = (from: number, to: number) =>
		samples
			.subarray(Math.round(from * RATE), Math.round(to * RATE))
			.reduce((peak, v) => Math.max(peak, Math.abs(v)), 0);
	const seconds = samples.findLastIndex((v) => Math.abs(v) > 0.001) / RATE;
	const loudness = momentaryLoudness(samples);
	const pop = peakIn(0, 0.15);
	const jingle = peakIn(0.2, 3);
	const summary = `${seconds.toFixed(2)} s, peak ${decibels(Math.max(pop, jingle))} dBFS (pop ${decibels(pop)}, jingle ${decibels(jingle)}), loudest 400 ms ${loudness.toFixed(1)} LUFS`;
	expect(Math.max(pop, jingle) < 0.7, `the sound should not clip: ${summary}`);
	expect(
		pop > 0.2 && jingle > 0.2,
		`pop and jingle should both be heard: ${summary}`,
	);
	expect(
		pop < jingle * 2,
		`the pop should not tower over the jingle: ${summary}`,
	);
	expect(
		seconds > 1.2 && seconds < 2,
		`the sound should last a second and a half or so: ${summary}`,
	);
	expect(
		loudness > -24 && loudness < -16,
		`the sound should be moderate: ${summary}`,
	);
	expect(
		peakIn(0, 0.005) < 0.001 && peakIn(2.5, 3) < 0.0001,
		"the sound should start from silence and fade back into it",
	);
	const path = join(EVIDENCE_DIR, "win-sound.wav");
	await writeFile(path, wav(samples, RATE));
	console.log(`✔ win sound rendered: ${summary} (${path})`);
}

function decibels(level: number): string {
	return (20 * Math.log10(level)).toFixed(1);
}

/** Loudest 400 ms in LUFS, K-weighted as in ITU-R BS.1770 with its 48 kHz coefficients. */
function momentaryLoudness(samples: Float32Array): number {
	const filter = (
		input: Float64Array,
		[b0, b1, b2]: readonly [number, number, number],
		[a1, a2]: readonly [number, number],
	) => {
		let [x1, x2, y1, y2] = [0, 0, 0, 0];
		return input.map((x) => {
			const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
			[x2, x1, y2, y1] = [x1, x, y1, y];
			return y;
		});
	};
	const shelved = filter(
		Float64Array.from(samples),
		[1.53512485958697, -2.69169618940638, 1.19839281085285],
		[-1.69065929318241, 0.73248077421585],
	);
	const weighted = filter(
		shelved,
		[1, -2, 1],
		[-1.99004745483398, 0.99007225036621],
	);
	const size = 19_200;
	let loudest = 0;
	for (let from = 0; from + size <= weighted.length; from += 480) {
		const power = weighted
			.subarray(from, from + size)
			.reduce((sum, v) => sum + v * v, 0);
		loudest = Math.max(loudest, power / size);
	}
	return -0.691 + 10 * Math.log10(loudest);
}

/** 16-bit mono WAV. */
function wav(samples: Float32Array, rate: number): Buffer {
	const data = Buffer.alloc(samples.length * 2);
	samples.forEach((v, i) => {
		data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32_767), i * 2);
	});
	const header = Buffer.alloc(44);
	header.write("RIFF", 0);
	header.writeUInt32LE(36 + data.length, 4);
	header.write("WAVEfmt ", 8);
	header.writeUInt32LE(16, 16);
	header.writeUInt16LE(1, 20);
	header.writeUInt16LE(1, 22);
	header.writeUInt32LE(rate, 24);
	header.writeUInt32LE(rate * 2, 28);
	header.writeUInt16LE(2, 32);
	header.writeUInt16LE(16, 34);
	header.write("data", 36);
	header.writeUInt32LE(data.length, 40);
	return Buffer.concat([header, data]);
}
