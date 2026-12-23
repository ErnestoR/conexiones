import { type DifficultyTier, TIER_NAMES } from "~/data/schema";
import {
	BAR_HEIGHTS,
	TIER_BARS,
	TIER_CLASSES,
	tierLabel,
	UNLIT_CLASS,
} from "./difficulty";

interface DifficultyIndicatorProps {
	tier: DifficultyTier;
	/** Print the tier's name next to the meter where there is room. */
	showLabel?: boolean;
	className?: string;
}

/**
 * Three small vertical bars, lit from the left: one green for easy, two
 * yellow for medium, three red for hard. One `img` for assistive tech, named
 * `Dificultad: <tier>`, which is also the hover tooltip.
 */
export function DifficultyIndicator({
	tier,
	showLabel = false,
	className = "",
}: DifficultyIndicatorProps) {
	const label = tierLabel(tier);
	return (
		<span
			aria-label={label}
			className={`inline-flex items-center gap-1.5 ${className}`}
			data-tier={tier}
			role="img"
			title={label}
		>
			<span className="flex items-end gap-[2px]">
				{BAR_HEIGHTS.map((height, i) => {
					const lit = i < TIER_BARS[tier];
					return (
						<span
							className={`w-[3px] rounded-[1px] ${height} ${lit ? TIER_CLASSES[tier] : UNLIT_CLASS}`}
							data-lit={lit ? "true" : "false"}
							key={height}
						/>
					);
				})}
			</span>
			{showLabel ? (
				<span className="text-xs text-stone-600 dark:text-stone-400">
					{TIER_NAMES[tier]}
				</span>
			) : null}
		</span>
	);
}
