import type { entryName } from "./entryName";
import { KeyboardHelp } from "./KeyboardHelp";

/** The rules in fewer and simpler words, and the way back to the ordinary game. */
export function KidsHelp({
	entries,
}: {
	entries: ReturnType<typeof entryName>;
}) {
	return (
		<ul className="list-disc space-y-1 pl-5">
			<li>
				Busca cuatro {entries} que vayan en el mismo grupo, por ejemplo, cuatro
				animales.
			</li>
			<li>
				Cada grupo es diferente: cosas que se parecen, cosas de un lugar, cosas
				que haces…
			</li>
			<li>Toca las cuatro fichas y luego «Enviar».</li>
			<li>
				Si sale «¡Casi!», sabes que acertaste en tres, pero no cuál sobra.
			</li>
			<li>Puedes fallar tres veces. A la cuarta, se acaba el juego.</li>
			<li>¿No sabes cuál sigue? Toca «Pista». Tienes tres.</li>
			<li>En «Días» puedes jugar los de otros días.</li>
			<li>Para volver al juego de siempre, toca «Conexiones», arriba.</li>
			<KeyboardHelp />
		</ul>
	);
}
