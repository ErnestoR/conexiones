import { CatchBoundary } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { setTrouble } from "./trouble";

/** A part of the page that can break alone: the rest stays, with `instead` in its place. Without either, nobody misses it. */
export function Part({
	children,
	instead = null,
	onError,
}: {
	children: ReactNode;
	instead?: ReactNode;
	onError?: () => void;
}) {
	return (
		<CatchBoundary
			errorComponent={() => instead}
			getResetKey={() => 0}
			onCatch={() => onError?.()}
		>
			{children}
		</CatchBoundary>
	);
}

/** What the player opens over the page. When it breaks it closes, so that it can be opened again, and the player hears of it. */
export function OverPage({
	children,
	onClose,
}: {
	children: ReactNode;
	onClose: () => void;
}) {
	return (
		<Part
			onError={() => {
				onClose();
				setTrouble(true);
			}}
		>
			{children}
		</Part>
	);
}
