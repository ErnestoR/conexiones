import { describe, expect, it } from "vitest";
import { arrowTarget, type Place } from "./boardKeys";

const tile = (at: number): Place => ({ on: "tile", at });
const button = (at: number): Place => ({ on: "button", at });
/** `Pista`, `Mezclar`, `Deseleccionar todo` and `Enviar`: which can be pressed. */
const NONE_SELECTED = [true, true, false, false];
const FOUR_SELECTED = [true, true, true, true];
const BUSY = [false, false, false, false];

describe("the arrows on the board", () => {
	it("go to the next tile and stop at the edges", () => {
		const go = (key: string, at: number) =>
			arrowTarget(key, tile(at), 16, NONE_SELECTED);
		expect(go("ArrowRight", 5)).toEqual(tile(6));
		expect(go("ArrowLeft", 5)).toEqual(tile(4));
		expect(go("ArrowUp", 5)).toEqual(tile(1));
		expect(go("ArrowDown", 5)).toEqual(tile(9));
		expect(go("ArrowRight", 7)).toBeNull();
		expect(go("ArrowLeft", 4)).toBeNull();
		expect(go("ArrowUp", 2)).toBeNull();
	});

	it("go down to `Enviar` once it can be pressed, or else to the first button that can", () => {
		const down = (tiles: number, buttons: boolean[]) =>
			arrowTarget("ArrowDown", tile(tiles - 2), tiles, buttons);
		for (const tiles of [16, 12, 8, 4]) {
			expect(down(tiles, FOUR_SELECTED)).toEqual(button(3));
			expect(down(tiles, NONE_SELECTED)).toEqual(button(0));
			expect(down(tiles, [false, true, true, false])).toEqual(button(1));
			expect(down(tiles, BUSY)).toBeNull();
		}
	});

	it("go along the buttons that can be pressed, and back up", () => {
		const go = (key: string, at: number, buttons: boolean[], tiles = 12) =>
			arrowTarget(key, button(at), tiles, buttons);
		expect(go("ArrowLeft", 3, FOUR_SELECTED)).toEqual(button(2));
		expect(go("ArrowLeft", 3, [true, false, false, true])).toEqual(button(0));
		expect(go("ArrowRight", 0, [true, false, true, true])).toEqual(button(2));
		expect(go("ArrowRight", 1, NONE_SELECTED)).toBeNull();
		expect(go("ArrowLeft", 0, FOUR_SELECTED)).toBeNull();
		expect(go("ArrowUp", 3, FOUR_SELECTED)).toEqual(tile(11));
		expect(go("ArrowUp", 0, FOUR_SELECTED)).toEqual(tile(8));
		expect(go("ArrowDown", 0, FOUR_SELECTED)).toBeNull();
		expect(go("ArrowUp", 0, BUSY, 0)).toBeNull();
	});

	it("leave every other key to the browser", () => {
		for (const key of ["Tab", "Enter", " ", "Home", "PageDown", "a"])
			for (const place of [tile(5), button(1)])
				expect(arrowTarget(key, place, 16, FOUR_SELECTED)).toBeNull();
	});
});
