import {
	type Browser,
	type BrowserContext,
	type BrowserContextOptions,
	chromium,
	type LaunchOptions,
	webkit,
} from "playwright";

/** The owner's statistics (`src/metrics/`), where no test may ever arrive. */
const NO_COUNTER = "--host-resolver-rules=MAP *.goatcounter.com ~NOTFOUND";

/** All that this program has opened. */
const opened: (Browser | BrowserContext)[] = [];

/** The contexts that are open now, of every browser. */
export const openContexts = (): BrowserContext[] =>
	opened.flatMap((it) => ("contexts" in it ? it.contexts() : it));

export const closeBrowsers = () => Promise.all(opened.map((it) => it.close()));

/**
 * Opens a test browser that nobody can hear, headless or with a window. Every
 * script that needs a browser gets it here, because the win sound would play
 * on the computer of whoever is working on it: Playwright mutes only a headless
 * Chromium by itself. The page notices nothing: its audio runs, on time.
 * Chromium does not find the site's counter either. WebKit has no option for
 * it; there the game itself does not count, because a script drives it.
 *
 * With a `profile`, a folder, it stores what it keeps there, as a phone does,
 * and gives its one context. Without one all is in memory, as in a private
 * window, where WebKit forgets the offline copy soon after the last page closes.
 */
export async function openBrowser(
	engine: "chromium" | "webkit",
	options: LaunchOptions & BrowserContextOptions & { profile: string },
): Promise<BrowserContext>;
export async function openBrowser(
	engine: "chromium" | "webkit",
	options?: LaunchOptions,
): Promise<Browser>;
export async function openBrowser(
	engine: "chromium" | "webkit",
	{ profile, ...given }: LaunchOptions & { profile?: string } = {},
): Promise<Browser | BrowserContext> {
	const options =
		engine === "chromium"
			? { ...given, args: [...(given.args ?? []), "--mute-audio", NO_COUNTER] }
			: given;
	if (profile !== undefined) {
		const type = engine === "chromium" ? chromium : webkit;
		const context = await type.launchPersistentContext(profile, options);
		opened.push(context);
		if (engine === "webkit") await context.addInitScript(muteSpeakers);
		return context;
	}
	const browser = await (engine === "chromium" ? chromium : webkit).launch(
		options,
	);
	opened.push(browser);
	if (engine === "chromium") return browser;
	const newContext = browser.newContext.bind(browser);
	// `browser.newPage` opens its context with this one too.
	browser.newContext = async (contextOptions) => {
		const context = await newContext(contextOptions);
		await context.addInitScript(muteSpeakers);
		return context;
	};
	return browser;
}

/**
 * Init script, for WebKit, which has no option for it: what a page sends to the
 * speakers goes through a gain of zero. Only Web Audio, the one thing that the
 * game plays with. An `OfflineAudioContext` renders as always.
 */
export function muteSpeakers() {
	const speakers = Object.getOwnPropertyDescriptor(
		BaseAudioContext.prototype,
		"destination",
	)?.get as (this: AudioContext) => AudioDestinationNode;
	const muted = new WeakMap<AudioContext, GainNode>();
	Object.defineProperty(AudioContext.prototype, "destination", {
		// A popup runs this twice.
		configurable: true,
		get(this: AudioContext) {
			let out = muted.get(this);
			if (!out) {
				out = new GainNode(this, { gain: 0 });
				out.connect(speakers.call(this));
				muted.set(this, out);
			}
			return out;
		},
	});
}
