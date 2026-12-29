import { type DifficultyTier, TIER_NAMES, type TileKind } from "~/data/schema";
import {
	BAR_HEIGHTS,
	PICTOGRAM_CLASS,
	PICTOGRAM_NAME,
	TIER_BARS,
	TIER_CLASSES,
	tierLabel,
	UNLIT_CLASS,
} from "./difficulty";
import { PictogramIcon } from "./PictogramIcon";

interface DifficultyIndicatorProps {
	tier: DifficultyTier;
	/** A pictogram puzzle shows its icon instead of the bars. */
	tiles: TileKind;
	/** Print the name next to the mark where there is room. */
	showLabel?: boolean;
}

function Bars({ tier }: { tier: DifficultyTier }) {
	return (
		<span className="flex items-end gap-[2px]">
			{BAR_HEIGHTS.map((height, i) => {
				const lit = i < TIER_BARS[tier];
				return (
					<span
						className={`w-1 rounded-[1px] forced-color-adjust-none ${height} ${lit ? TIER_CLASSES[tier] : UNLIT_CLASS}`}
						data-lit={lit ? "true" : "false"}
						key={height}
					/>
				);
			})}
		</span>
	);
}

/**
 * The mark next to a puzzle's number. A text puzzle shows its tier as three
 * small vertical bars, lit from the left: one green for easy, two yellow for
 * medium, three red for hard. A pictogram puzzle, always medium, shows the
 * pictogram icon instead. One `img` for assistive tech, named
 * `Dificultad: <tier>` or `Pictogramas`, which is also the hover tooltip.
 */
export function DifficultyIndicator({
	tier,
	tiles,
	showLabel = false,
}: DifficultyIndicatorProps) {
	const pictogram = tiles === "pictogram";
	const label = pictogram ? PICTOGRAM_NAME : tierLabel(tier);
	return (
		<span
			aria-label={label}
			className="inline-flex shrink-0 items-center gap-1.5"
			data-tier={tier}
			role="img"
			title={label}
		>
			{pictogram ? (
				<PictogramIcon className={`size-[18px] ${PICTOGRAM_CLASS}`} />
			) : (
				<Bars tier={tier} />
			)}
			{showLabel ? (
				<span className="text-xs text-stone-600 dark:text-stone-400">
					{pictogram ? PICTOGRAM_NAME : TIER_NAMES[tier]}
				</span>
			) : null}
		</span>
	);
}
