import { afterEach, expect, it, vi } from "vitest";
import { startOffline } from "./page";

const refuse = () => {
	throw new DOMException("refused", "SecurityError");
};

afterEach(() => {
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
});

/** Whatever nobody catches here opens a notice over the board. */
it.each([
	["never gets ready", async () => refuse()],
	["takes no message", async () => ({ active: { postMessage: refuse } })],
])("nobody hears of a service worker that %s", async (_, ready) => {
	const missed = vi.fn();
	process.on("unhandledRejection", missed);
	vi.stubEnv("PROD", true);
	vi.stubGlobal("window", new EventTarget());
	vi.stubGlobal("document", new EventTarget());
	vi.stubGlobal("navigator", {
		serviceWorker: { register: async () => refuse(), ready: ready() },
	});
	startOffline();
	await new Promise((resolve) => setTimeout(resolve));
	process.off("unhandledRejection", missed);
	expect(missed).not.toHaveBeenCalled();
});
