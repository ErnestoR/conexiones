import { pictogramLabels } from "~/data/schema";
import {
	type GameState,
	mistakesLeft,
	type SubmitOutcome,
} from "~/game/engine";

/** What a screen reader hears when a guess has played out, all in one go: the result, and the mistakes left when it cost one. */
export function guessHeard(outcome: SubmitOutcome, after: GameState): string {
	if (outcome.kind === "repeat") return "Ya lo intentaste.";
	if (outcome.status === "lost")
		return "Fin de la partida: ya no te quedan errores. Estos son los grupos.";
	if (outcome.kind === "correct") {
		const labels = pictogramLabels(after.puzzle);
		const { category, words } = outcome.group;
		return `Grupo resuelto: ${category}. ${words.map((word) => labels?.[word] ?? word).join(", ")}.`;
	}
	const left = `Errores restantes: ${mistakesLeft(after)}.`;
	return outcome.kind === "one-away"
		? `¡Casi! ${left}`
		: `No es un grupo. ${left}`;
}
