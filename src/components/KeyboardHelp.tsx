/** The one rule about the keyboard, only on a device with a mouse or a trackpad: a page cannot tell that there is a keyboard, and a phone has neither. */
export function KeyboardHelp() {
	return (
		<li className="hidden any-pointer-fine:list-item">
			Con el teclado: muévete por el tablero con las flechas, elige con la barra
			espaciadora y baja hasta «Enviar».
		</li>
	);
}
