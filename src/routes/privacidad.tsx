import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Knob } from "~/components/Knob";
import { pressOnce } from "~/components/pressable";
import { setCounted, useCounted } from "~/metrics/page";

/** What it says about counting has to stay true of `src/metrics/` and docs/adr/0024; about GoatCounter, of its privacy policy. */
export const Route = createFileRoute("/privacidad")({
	head: () => ({ meta: [{ title: "Conexiones · Privacidad" }] }),
	component: Privacy,
});

function Privacy() {
	return (
		<main className="mx-auto max-w-lg px-4 py-4">
			<h1 className="text-lg font-bold">Privacidad</h1>
			<Part title="Lo que se queda contigo">
				<p>
					Tus partidas, tus resultados, tu racha y tus ajustes se guardan solo
					en este dispositivo.
				</p>
				<p>
					Si el juego no puede leer algo de eso, aparta una copia aquí mismo,
					que «Borrar progreso» también borra. Si una página falla, la falla se
					anota en la pestaña hasta que la cierres, y no se envía.
				</p>
			</Part>
			<Part title="Lo que se cuenta">
				<p>
					Se cuentan las visitas y cuántos rompecabezas de cada tipo se
					empiezan, se ganan o se pierden, y con cuántas pistas. Sirve para
					saber cuánto se juega y qué tipos son demasiado difíciles.
				</p>
				<ul className="list-disc space-y-1 pl-5">
					<li>Sin cookies, sin anuncios y sin nombres.</li>
					<li>No se envía qué rompecabezas jugaste ni lo que intentaste.</li>
					<li>En la sección para niños no se cuenta nada.</li>
				</ul>
			</Part>
			<Part title="Quién lleva la cuenta">
				<p>
					La lleva <Out to="https://www.goatcounter.com">GoatCounter</Out>, un
					servicio de estadísticas. Como cualquier sitio que visitas, recibe tu
					dirección IP y el nombre de tu navegador. Los usa para no contar dos
					veces la misma visita. Según su política, los tiene en memoria 8 horas
					como máximo y no los guarda en su base de datos. También puede sumar
					las visitas por navegador, sistema, país e idioma. Lo explica en{" "}
					<Out to="https://www.goatcounter.com/help/privacy">
						su política de privacidad
					</Out>
					, en inglés.
				</p>
			</Part>
			<Part title="Tú decides">
				{/* What is saved is this device's, and the built page does not know it. */}
				<ClientOnly fallback={<div className="h-12" />}>
					<CountSwitch />
				</ClientOnly>
				<p id="count-note">
					Si lo apagas, no se envía nada. Vale solo para este navegador. En un
					iPhone, la app instalada tiene su propio ajuste.
				</p>
			</Part>
		</main>
	);
}

function Part({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section className="mt-5 space-y-2">
			<h2 className="font-bold">{title}</h2>
			{children}
		</section>
	);
}

function Out({ to, children }: { to: string; children: ReactNode }) {
	return (
		<a className="font-medium underline underline-offset-2" href={to}>
			{children}
		</a>
	);
}

function CountSwitch() {
	const counted = useCounted();
	return (
		<button
			aria-checked={counted}
			aria-describedby="count-note"
			className="flex min-h-12 w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-stone-300 px-3 py-2 text-left font-semibold hover:bg-stone-200 dark:border-stone-700 dark:hover:bg-stone-800"
			onClick={() => setCounted(!counted)}
			onKeyDown={pressOnce}
			role="switch"
			type="button"
		>
			Contar este dispositivo
			<Knob on={counted} />
		</button>
	);
}
