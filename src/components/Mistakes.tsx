import { MAX_MISTAKES } from "~/game/engine";

export function Mistakes({ left }: { left: number }) {
	return (
		<div
			aria-live="polite"
			className="flex items-center justify-center gap-2 text-sm"
		>
			<span>Errores restantes:</span>
			<span
				aria-label={`${left} de ${MAX_MISTAKES}`}
				className="flex gap-1.5"
				role="img"
			>
				{Array.from({ length: MAX_MISTAKES }, (_, i) => (
					<span
						className={`size-3.5 rounded-full transition-colors ${i < left ? "bg-stone-700 dark:bg-stone-200" : "bg-transparent"}`}
						// biome-ignore lint/suspicious/noArrayIndexKey: dots are positional and never reorder
						key={i}
					/>
				))}
			</span>
		</div>
	);
}
