/** How to put the game on the home screen. The installed app does not show it. */
export function InstallHelp() {
	return (
		<section
			aria-labelledby="install-title"
			className="standalone:hidden mt-4 border-t border-stone-200 pt-3 dark:border-stone-800"
		>
			<h2 className="font-semibold" id="install-title">
				Juega desde tu pantalla de inicio
			</h2>
			<p className="mt-1">
				Instala Conexiones como app: se abre en pantalla completa y funciona sin
				conexión.
			</p>
			<ul className="mt-2 list-disc space-y-1 pl-5">
				<li>
					<span className="font-semibold">iPhone:</span> en Safari, toca
					«Compartir» (puede estar en el menú de la página) y luego «Agregar a
					Inicio». Si no aparece, busca en «Ver más».
				</li>
				<li>
					<span className="font-semibold">Android:</span> en Chrome, abre el
					menú ⋮, toca «Instalar y crear acceso directo» o «Agregar a la
					pantalla principal» y luego «Instalar».
				</li>
			</ul>
			<p className="mt-2 text-stone-600 dark:text-stone-400">
				En iPhone, la app empieza sin tu progreso de Safari. Ábrela una vez con
				internet y ya podrás jugar sin conexión.
			</p>
		</section>
	);
}
