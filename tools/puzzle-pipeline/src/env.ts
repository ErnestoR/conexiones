import { existsSync } from "node:fs";

/**
 * Loads `.env` files into `process.env` without overriding variables that are
 * already set (Node's built-in loader has the same semantics as dotenv).
 * Returns the paths that were loaded.
 */
export function loadDotEnv(candidatePaths: readonly string[]): string[] {
	const loaded: string[] = [];
	for (const candidate of candidatePaths) {
		if (!existsSync(candidate)) {
			continue;
		}
		try {
			process.loadEnvFile(candidate);
			loaded.push(candidate);
		} catch {
			// Unreadable or malformed file: ignore, the SDK reports missing credentials later.
		}
	}
	return loaded;
}
