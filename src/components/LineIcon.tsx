/** An icon drawn with one line in the text color. Decorative: the name of what it is on says what it means. */
export function LineIcon({
	path,
	className = "size-5.5 shrink-0",
	width = 2,
}: {
	path: string;
	className?: string;
	/** Of the line, in a box of 24. */
	width?: number;
}) {
	return (
		<svg
			aria-hidden="true"
			className={className}
			fill="none"
			stroke="currentColor"
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeWidth={width}
			viewBox="0 0 24 24"
		>
			<path d={path} />
		</svg>
	);
}
