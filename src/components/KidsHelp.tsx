import type { Ref } from "react";
import type { entryName } from "./entryName";
import { HelpBox } from "./HelpPanel";

/** The rules in fewer and simpler words, and the way back to the ordinary game. */
export function KidsHelp({
	entries,
	ref,
}: {
	entries: ReturnType<typeof entryName>;
	ref: Ref<HTMLDetailsElement>;
}) {
	return (
		<HelpBox ref={ref}>
			<ul className="mt-2 list-disc space-y-1 pl-5">
				<li>
					Busca cuatro {entries} que van en el mismo grupo, por ejemplo, cuatro
					animales.
				</li>
				<li>Toca las cuatro fichas y luego «Enviar».</li>
				<li>Si sale «¡Casi!», acertaste en tres.</li>
				<li>Puedes fallar tres veces. A la cuarta, se acaba el juego.</li>
				<li>¿No sabes cuál sigue? Toca «Pista». Tienes tres.</li>
				<li>En «Días» puedes jugar los de otros días.</li>
				<li>Para volver al juego de siempre, toca «Conexiones», arriba.</li>
			</ul>
		</HelpBox>
	);
}
