import { useState } from "react";
import { isCounted, setCounted } from "~/metrics/page";

/** What the site counts, and the way out of it. It is the only one in an installed app, which has no address bar for GoatCounter's own link. */
export function MetricsNote() {
	const [counted, setShown] = useState(isCounted);
	return (
		<section
			aria-labelledby="metrics-title"
			className="mt-4 border-t border-stone-200 pt-3 dark:border-stone-800"
		>
			<h3 className="font-semibold" id="metrics-title">
				Estadísticas del sitio
			</h3>
			<p className="mt-1">
				Se cuentan las visitas y las partidas, sin cookies y sin saber de quién
				son.
			</p>
			<label className="flex min-h-11 items-center gap-2">
				<input
					checked={counted}
					className="size-4 shrink-0 accent-stone-900 dark:accent-stone-100"
					onChange={({ target }) => {
						setCounted(target.checked);
						// What was kept, not what was asked for.
						setShown(isCounted());
					}}
					type="checkbox"
				/>
				Contar este dispositivo
			</label>
		</section>
	);
}
