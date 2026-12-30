import { LineIcon } from "./LineIcon";

/** The light bulb that marks everything about tips: the button, the tips given and the two tiles of a pair. */
export function TipIcon({ className }: { className: string }) {
	return (
		<LineIcon
			className={className}
			path="M8.5 15.5a6.5 6.5 0 1 1 7 0c-.6.5-.9 1.2-.9 2H9.4c0-.8-.3-1.5-.9-2ZM10 21h4"
			width={2.25}
		/>
	);
}
