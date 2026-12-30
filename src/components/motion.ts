/** Durations in milliseconds of every piece of board choreography. */
export const MOTION = {
	/** Gap between one tile's bounce and the next after `Enviar`. */
	bounceStep: 90,
	bounce: 320,
	/** Tiles travelling to the first row (FLIP) and `Mezclar` moves. */
	move: 420,
	/** Four tiles fading into their bar while the bar grows in. */
	merge: 300,
	shake: 450,
	/** Pause between two groups revealed after a loss. */
	revealGap: 350,
	/** Confetti plays alone this long before the end screen opens. */
	endScreenDelay: 1100,
} as const;

/** After a loss, how long the four groups stay in sight before the end screen opens by itself. Reduced motion does not change it. */
export const LOSS_END_SCREEN_MS = 20_000;

/** How long a submitted guess bounces before its result shows. */
export const BOUNCE_TOTAL_MS = MOTION.bounceStep * 3 + MOTION.bounce;

/** How long a toast stays. */
export const TOAST_MS = 1800;

/** A second tap this soon after a tip, or after the question before the progress is erased has opened, is a double tap: nobody wants the next tip yet, nor has read the question. */
export const TIP_GUARD_MS = 600;

/** Id given to every FLIP move so an interrupted move can be continued. */
export const FLIP_ID = "flip";

export const EASE_OUT = "cubic-bezier(0.2, 0.8, 0.2, 1)";
