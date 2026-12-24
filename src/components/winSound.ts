import { type SubmitOutcome, seededRng } from "~/game/engine";

/**
 * The sound of a win: a party popper as the confetti bursts, then a short
 * marimba jingle. All of it is synthesized with Web Audio, so there is no file
 * to download. Times are in seconds from the pop, levels are linear gain.
 */

/** C major going up, ending on an open chord. */
const JINGLE = [
	{ at: 0.2, hz: 523.25, level: 0.2 },
	{ at: 0.31, hz: 659.26, level: 0.2 },
	{ at: 0.42, hz: 783.99, level: 0.2 },
	{ at: 0.55, hz: 1046.5, level: 0.21 },
	{ at: 0.74, hz: 783.99, level: 0.11 },
	{ at: 0.74, hz: 1318.51, level: 0.17 },
] as const;

/** What makes a sine sound like a wooden bar: two higher partials that die away first. */
const MARIMBA = [
	{ ratio: 1, level: 1, decay: 1.1 },
	{ ratio: 3.93, level: 0.18, decay: 0.16 },
	{ ratio: 9.5, level: 0.05, decay: 0.05 },
] as const;

/** Room before the first sample, so the pop's attack is never cut. */
const LEAD = 0.01;
/** A sound the browser only lets start this long after its moment is dropped. */
const LATE_MS = 1000;
const FADE_OUT_MS = 60;

/** Whether a guess earns the win sound: only the one that solves the fourth group, with the switch on. */
export function playsWinSound(
	outcome: SubmitOutcome,
	soundOn: boolean,
): boolean {
	return soundOn && outcome.kind === "correct" && outcome.status === "won";
}

/** Starts at silence, reaches `level` in `attack` and fades out over `decay`. */
function envelope(
	context: BaseAudioContext,
	at: number,
	{ level, attack, decay }: { level: number; attack: number; decay: number },
): GainNode {
	const node = context.createGain();
	node.gain.setValueAtTime(0, at);
	node.gain.linearRampToValueAtTime(level, at + attack);
	node.gain.exponentialRampToValueAtTime(level / 1000, at + attack + decay);
	return node;
}

/** White noise, the same on every play so the level that was measured is the level players hear. */
function noise(context: BaseAudioContext, seconds: number): AudioBuffer {
	const length = Math.ceil(seconds * context.sampleRate);
	const buffer = context.createBuffer(1, length, context.sampleRate);
	const samples = buffer.getChannelData(0);
	const random = seededRng(7);
	for (let i = 0; i < length; i++) samples[i] = random() * 2 - 1;
	return buffer;
}

function schedulePop(
	context: BaseAudioContext,
	out: AudioNode,
	at: number,
): AudioScheduledSourceNode[] {
	const hiss = noise(context, 0.7);
	const noiseThrough = (
		filter: { type: BiquadFilterType; hz: number; q: number },
		shape: GainNode,
		seconds: number,
	) => {
		const source = context.createBufferSource();
		source.buffer = hiss;
		const band = context.createBiquadFilter();
		band.type = filter.type;
		band.frequency.value = filter.hz;
		band.Q.value = filter.q;
		source.connect(band).connect(shape).connect(out);
		source.start(at);
		source.stop(at + seconds);
		return source;
	};

	// The thump of the air leaving the tube: a quick drop in pitch.
	const thump = context.createOscillator();
	thump.frequency.setValueAtTime(340, at);
	thump.frequency.exponentialRampToValueAtTime(75, at + 0.07);
	thump
		.connect(envelope(context, at, { level: 0.42, attack: 0.002, decay: 0.13 }))
		.connect(out);
	thump.start(at);
	thump.stop(at + 0.14);

	const snap = noiseThrough(
		{ type: "bandpass", hz: 1500, q: 0.7 },
		envelope(context, at, { level: 0.65, attack: 0.001, decay: 0.08 }),
		0.09,
	);

	// Paper streamers: thin noise that flutters as it trails off.
	const flutter = context.createGain();
	const random = seededRng(11);
	const steps = 28;
	flutter.gain.setValueAtTime(0, at);
	flutter.gain.setValueCurveAtTime(
		Float32Array.from({ length: steps }, (_, i) =>
			i === 0 || i === steps - 1
				? 0
				: 0.09 * (1 - i / steps) ** 2 * (0.25 + 0.75 * random()),
		),
		at + 0.02,
		0.6,
	);
	const streamers = noiseThrough(
		{ type: "highpass", hz: 4500, q: 0.5 },
		flutter,
		0.65,
	);
	return [thump, snap, streamers];
}

function scheduleJingle(
	context: BaseAudioContext,
	out: AudioNode,
	at: number,
): AudioScheduledSourceNode[] {
	return JINGLE.flatMap((note) =>
		MARIMBA.map((partial) => {
			const start = at + note.at;
			const bar = context.createOscillator();
			bar.frequency.value = note.hz * partial.ratio;
			bar
				.connect(
					envelope(context, start, {
						level: note.level * partial.level,
						attack: 0.004,
						decay: partial.decay,
					}),
				)
				.connect(out);
			bar.start(start);
			bar.stop(start + 0.004 + partial.decay);
			return bar;
		}),
	);
}

function ended(source: AudioScheduledSourceNode): Promise<void> {
	return new Promise((resolve) => {
		source.onended = () => resolve();
	});
}

/** One playing of the win sound. */
export interface WinSound {
	/** Plays the pop now and the jingle after it. Only the first call counts, and none after `stop`. */
	play: () => void;
	/** Silences it and gives the audio device back. */
	stop: () => void;
}

const SILENT: WinSound = { play: () => {}, stop: () => {} };

/**
 * Opens the audio device for one win sound. Call it inside a tap: browsers keep
 * audio locked outside one, and the confetti bursts long after `Enviar`. Where
 * there is no audio, the result does nothing.
 */
export function openWinSound(): WinSound {
	let context: AudioContext;
	try {
		// Safari only: play over the music that is already on, and obey the iPhone's silent switch.
		const { audioSession } = navigator as Navigator & {
			audioSession?: { type: string };
		};
		if (audioSession) audioSession.type = "ambient";
		context = new AudioContext();
	} catch {
		return SILENT;
	}
	const out = context.createGain();
	out.connect(context.destination);
	let phase: "ready" | "playing" | "over" = "ready";

	const close = () => {
		phase = "over";
		context.close().catch(() => {});
	};
	context.resume().catch(() => {});

	return {
		play: () => {
			if (phase !== "ready") return;
			phase = "playing";
			const asked = performance.now();
			context
				.resume()
				.then(() => {
					if (phase !== "playing") return;
					if (performance.now() - asked > LATE_MS) {
						close();
						return;
					}
					const at = context.currentTime + LEAD;
					const sources = [
						...schedulePop(context, out, at),
						...scheduleJingle(context, out, at),
					];
					void Promise.all(sources.map(ended)).then(close);
				})
				.catch(close);
		},
		stop: () => {
			if (phase === "over") return;
			phase = "over";
			out.gain.setTargetAtTime(0, context.currentTime, FADE_OUT_MS / 5000);
			setTimeout(close, FADE_OUT_MS);
		},
	};
}
