// A local GitHub Pages: a built site under /conexiones/, a redirect to a
// folder's slash, 404.html for unknown paths, compressed text and a ten minute
// cache. For the offline tests it can also change the site it serves, stop
// answering or go down.
import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, normalize } from "node:path";
import { gzipSync } from "node:zlib";

export const BASE = "/conexiones";
// An address, not `localhost`: a dev server of another workspace that holds the
// port on ::1 would answer instead, with its own puzzles.
export const HOST = "127.0.0.1";

const MIME: Record<string, string> = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".svg": "image/svg+xml",
	".json": "application/json; charset=utf-8",
	".webmanifest": "application/manifest+json; charset=utf-8",
	".png": "image/png",
	".woff2": "font/woff2",
};

export interface PagesServer {
	origin: string;
	/** Folder of the built site; assign another one to deploy it. */
	site: string;
	/**
	 * `down` drops every connection. `stuck` and `lost` hold the requests that
	 * `sticks` picks: until it is over, or for ever, as when a phone changes networks.
	 */
	network: "up" | "down" | "stuck" | "lost";
	sticks: (file: string) => boolean;
	/** Every answer so far: path under the base, status and bytes of the body as sent. */
	log: { file: string; status: number; bytes: number }[];
	close(): void;
}

async function read(site: string, file: string): Promise<Buffer | null> {
	const path = normalize(join(site, file));
	if (!path.startsWith(site)) return null;
	try {
		return (await stat(path)).isFile() ? await readFile(path) : null;
	} catch {
		return null;
	}
}

async function isFolder(site: string, file: string): Promise<boolean> {
	return (await read(site, `${file}/index.html`)) !== null;
}

/** Serves `site` on `port`; 0 picks a free one. `?spa` on any URL forces the 404.html answer. */
export async function servePages(
	site: string,
	port: number,
): Promise<PagesServer> {
	const http = createServer(async (req, res) => {
		const url = new URL(req.url ?? "/", "http://localhost");
		const file = decodeURIComponent(url.pathname.slice(BASE.length + 1));
		while (pages.network === "stuck" && pages.sticks(file))
			await new Promise((resolve) => setTimeout(resolve, 50));
		if (pages.network === "lost" && pages.sticks(file)) return;
		if (pages.network === "down") {
			req.socket.destroy();
			return;
		}
		const send = (
			status: number,
			headers: Record<string, string>,
			body: Buffer = Buffer.alloc(0),
		) => {
			pages.log.push({ file, status, bytes: body.length });
			res.writeHead(status, headers).end(body);
		};
		if (!`${url.pathname}/`.startsWith(`${BASE}/`))
			return send(404, {}, Buffer.from("outside base path"));
		const forced = url.searchParams.has("spa");
		if (
			!forced &&
			!url.pathname.endsWith("/") &&
			(await isFolder(pages.site, file))
		)
			return send(301, { location: `${url.pathname}/${url.search}` });
		const name = file === "" || file.endsWith("/") ? `${file}index.html` : file;
		const found = forced ? null : await read(pages.site, name);
		const body = found ?? (await read(pages.site, "404.html"));
		if (!body) return send(404, {}, Buffer.from("missing 404.html"));
		const type = MIME[found ? extname(name) : ".html"];
		const etag = `"${createHash("sha256").update(body).digest("hex").slice(0, 16)}"`;
		const headers: Record<string, string> = {
			"content-type": type ?? "application/octet-stream",
			vary: "Accept-Encoding",
			etag,
			...(found ? { "cache-control": "max-age=600" } : {}),
		};
		if (found && req.headers["if-none-match"] === etag)
			return send(304, headers);
		const text = /text|json|svg/.test(type ?? "");
		if (text && /gzip/.test(String(req.headers["accept-encoding"])))
			return send(
				found ? 200 : 404,
				{ ...headers, "content-encoding": "gzip" },
				gzipSync(body),
			);
		send(found ? 200 : 404, headers, body);
	});
	const pages: PagesServer = {
		origin: "",
		site,
		network: "up",
		sticks: () => true,
		log: [],
		close() {
			http.close();
			http.closeAllConnections();
		},
	};
	await new Promise<void>((resolve) => http.listen(port, HOST, resolve));
	pages.origin = `http://${HOST}:${(http.address() as AddressInfo).port}`;
	return pages;
}
