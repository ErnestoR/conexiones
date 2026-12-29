/** The triangle of a play button, in the text color. Decorative: the text next to it says what plays. */
export function PlayIcon({ className }: { className: string }) {
	return (
		<svg
			aria-hidden="true"
			className={className}
			fill="currentColor"
			stroke="currentColor"
			strokeLinejoin="round"
			strokeWidth={2}
			viewBox="0 0 24 24"
		>
			<path d="M6 5v14l13-7Z" />
		</svg>
	);
}
