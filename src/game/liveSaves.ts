/**
 * What the version of December 30, 2026 (commit 624448f, the last one before
 * v1) saved while its real build played `testPuzzle`, letter by letter. Players
 * have saves like these, so every later version has to read them. Never edit
 * them: when the format changes, add what the new one saves.
 */
export const LIVE_GAMES = {
	/** Two tips, a mistake, two groups, `Mezclar`. */
	half: '{"v":1,"order":["Murciélago","Estrato","Amonite","Protocolo","Estalactita","Galería","Estocada","Trilobite","Fedatario","Careta","Sable","Gruta","Florete","Acta","Escritura","Ámbar"],"guesses":[["Florete","Sable","Careta","Estalactita"],["Ámbar","Trilobite","Amonite","Estrato"],["Estalactita","Gruta","Murciélago","Galería"]],"tips":["yellow","yellow"],"recorded":false,"resets":1}',
	won: '{"v":1,"order":["Amonite","Ámbar","Trilobite","Estrato","Florete","Careta","Sable","Estocada","Gruta","Estalactita","Galería","Murciélago","Acta","Fedatario","Escritura","Protocolo"],"guesses":[["Ámbar","Trilobite","Amonite","Estrato"],["Florete","Sable","Careta","Estocada"],["Estalactita","Gruta","Murciélago","Galería"],["Acta","Fedatario","Escritura","Protocolo"]],"tips":[],"recorded":true,"resets":1}',
	lost: '{"v":1,"order":["Florete","Acta","Trilobite","Estalactita","Amonite","Fedatario","Sable","Gruta","Ámbar","Careta","Escritura","Murciélago","Estocada","Estrato","Galería","Protocolo"],"guesses":[["Ámbar","Trilobite","Amonite","Florete"],["Florete","Sable","Careta","Estalactita"],["Estalactita","Gruta","Murciélago","Acta"],["Acta","Fedatario","Escritura","Ámbar"]],"tips":[],"recorded":true,"resets":1}',
	/** From before the player erased their progress once. */
	beforeReset:
		'{"v":1,"order":["Amonite","Ámbar","Trilobite","Estrato","Florete","Fedatario","Sable","Gruta","Acta","Careta","Escritura","Murciélago","Estocada","Estalactita","Galería","Protocolo"],"guesses":[["Ámbar","Trilobite","Amonite","Estrato"]],"tips":[],"recorded":false,"resets":0}',
	/** Only opened. */
	opened:
		'{"v":1,"order":["Florete","Acta","Trilobite","Estalactita","Amonite","Fedatario","Sable","Gruta","Ámbar","Careta","Escritura","Murciélago","Estocada","Estrato","Galería","Protocolo"],"guesses":[],"tips":[],"recorded":false,"resets":1}',
} as const;

/** After those games. */
export const LIVE_REST = {
	"conexiones:stats":
		'{"v":1,"played":2,"won":1,"currentStreak":1,"maxStreak":1,"lastWonDay":7}',
	"conexiones:resets": "1",
	"conexiones:sound": "false",
	"conexiones:appearance": '"dark"',
	"conexiones:tutorial": "true",
	"conexiones:tutorial:kids": "true",
} as const;
