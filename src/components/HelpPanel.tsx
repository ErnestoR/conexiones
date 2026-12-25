import type { ReactNode, Ref } from "react";
import type { TileKind } from "~/data/schema";
import { InstallHelp } from "./InstallHelp";

/** `¿Cómo se juega?`, closed until it is asked for. */
export function HelpBox({
	children,
	ref,
}: {
	children: ReactNode;
	ref: Ref<HTMLDetailsElement>;
}) {
	return (
		<details
			className="flex-1 rounded-lg border border-stone-200 px-4 py-3 text-sm dark:border-stone-800"
			ref={ref}
		>
			<summary className="cursor-pointer font-semibold">
				¿Cómo se juega?
			</summary>
			{children}
		</details>
	);
}

export function HelpPanel({
	tiles,
	ref,
}: {
	tiles: TileKind;
	ref: Ref<HTMLDetailsElement>;
}) {
	// Both are feminine, so every sentence agrees with either.
	const entries = tiles === "pictogram" ? "imágenes" : "palabras";
	return (
		<HelpBox ref={ref}>
			<ul className="mt-2 list-disc space-y-1 pl-5">
				<li>
					Encuentra los grupos de cuatro {entries} que tienen algo en común.
				</li>
				<li>
					Toca cuatro {entries} y pulsa «Enviar» para comprobar tu respuesta.
				</li>
				<li>
					Tienes cuatro errores permitidos. Si tres de cuatro {entries} son
					correctas, verás «¡Casi!».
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
			</ul>
			<InstallHelp />
		</HelpBox>
	);
}
