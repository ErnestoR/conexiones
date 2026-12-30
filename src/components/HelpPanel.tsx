import { isKids, type Puzzle } from "~/data/schema";
import { entryName } from "./entryName";
import { InstallHelp } from "./InstallHelp";
import { KeyboardHelp } from "./KeyboardHelp";
import { KidsHelp } from "./KidsHelp";
import { MetricsNote } from "./MetricsNote";
import { helpEntries } from "./tutorialScenes";

/** All the rules in writing, to look one thing up without playing the tutorial. */
export function HelpPanel({
	puzzle,
}: {
	puzzle: Pick<Puzzle, "audience" | "tiles">;
}) {
	if (isKids(puzzle)) return <KidsHelp entries={entryName(puzzle)} />;
	const entries = helpEntries(puzzle);
	return (
		<>
			<ul className="list-disc space-y-1 pl-5">
				<li>
					Encuentra los grupos de cuatro {entries} que tienen algo en común.
				</li>
				<li>
					Cada grupo puede ser de un tipo muy distinto: cosas que se parecen,
					frases por completar, juegos con los nombres…
				</li>
				<li>
					Toca cuatro {entries} y pulsa «Enviar» para comprobar tu respuesta.
				</li>
				<li>
					Tienes cuatro errores permitidos. Si tres de cuatro {entries} son
					correctas, verás «¡Casi!», pero no cuál sobra.
				</li>
				<li>
					Cada grupo tiene un color según su dificultad:{" "}
					<span className="font-semibold">amarillo</span> es el más fácil, luego{" "}
					<span className="font-semibold">verde</span>,{" "}
					<span className="font-semibold">azul</span> y{" "}
					<span className="font-semibold">morado</span>, el más difícil.
				</li>
				<li>Cuidado: algunas {entries} parecen encajar en más de un grupo.</li>
				<li>
					Si te atoras, pulsa «Pista». Tienes tres por partida y cada una dice
					un poco más: una idea, dos {entries} que van juntas y el nombre de un
					grupo. No cuentan como errores.
				</li>
				<li>
					Los rompecabezas de cada día se abren a la medianoche. En «Archivo»
					está el calendario con tus resultados.
				</li>
				<KeyboardHelp />
			</ul>
			<InstallHelp />
			<MetricsNote />
		</>
	);
}
