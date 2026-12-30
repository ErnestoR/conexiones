import { useEffect, useLayoutEffect, useRef } from "react";

interface ConfettiProps {
	/** Called once the burst has faded out, so the parent can unmount it. */
	onDone: () => void;
}

const COLORS = [
	"#fcd34d",
	"#a3e635",
	"#7dd3fc",
	"#f0abfc",
	"#fb7185",
	"#ffffff",
];
const COUNT = 160;
const DURATION_MS = 2600;
const FADE_MS = 700;

interface Particle {
	x: number;
	y: number;
	vx: number;
	vy: number;
	size: number;
	color: string;
	angle: number;
	spin: number;
	wobble: number;
	wobbleSpeed: number;
}

function burst(width: number, height: number): Particle[] {
	const particles: Particle[] = [];
	for (let i = 0; i < COUNT; i++) {
		// Up and outwards from a point a little above the middle of the screen.
		const direction = -Math.PI / 2 + (Math.random() - 0.5) * 1.6;
		const speed = 6 + Math.random() * 11;
		particles.push({
			x: width / 2 + (Math.random() - 0.5) * 40,
			y: height * 0.42,
			vx: Math.cos(direction) * speed,
			vy: Math.sin(direction) * speed,
			size: 6 + Math.random() * 6,
			color: COLORS[i % COLORS.length] as string,
			angle: Math.random() * Math.PI,
			spin: (Math.random() - 0.5) * 0.3,
			wobble: Math.random() * Math.PI * 2,
			wobbleSpeed: 0.15 + Math.random() * 0.15,
		});
	}
	return particles;
}

/**
 * A short confetti burst drawn on a full-screen canvas: ~160 tumbling
 * rectangles under gravity, gone in under three seconds. Rendered only on a
 * win and only by the client; the parent skips it under reduced motion.
 */
export function Confetti({ onDone }: ConfettiProps) {
	const layer = useRef<HTMLDivElement>(null);
	const ref = useRef<HTMLCanvasElement>(null);
	const done = useRef(onDone);
	done.current = onDone;

	// The browser paints a modal dialog over the whole page, and a popover over
	// what was there before it. So it opens again after every change of the game:
	// one of them is the end screen, which the confetti falls over. Browsers
	// without popovers let it fall behind.
	useLayoutEffect(() => {
		const popover = layer.current;
		popover?.showPopover?.();
		return () => popover?.hidePopover?.();
	});

	useEffect(() => {
		const canvas = ref.current;
		const context = canvas?.getContext("2d");
		if (!canvas || !context) return;
		const scale = Math.min(window.devicePixelRatio || 1, 2);
		const width = window.innerWidth;
		const height = window.innerHeight;
		canvas.width = width * scale;
		canvas.height = height * scale;
		context.scale(scale, scale);

		const particles = burst(width, height);
		let start: number | null = null;
		let last: number | null = null;
		let frame = 0;

		const draw = (now: number) => {
			start ??= now;
			last ??= now;
			// Speeds are tuned for 60 fps; scale them by the real frame time.
			const step = Math.min((now - last) / (1000 / 60), 3);
			last = now;
			const elapsed = now - start;
			const alpha = Math.min(1, (DURATION_MS - elapsed) / FADE_MS);
			context.clearRect(0, 0, width, height);
			context.globalAlpha = Math.max(0, alpha);
			for (const p of particles) {
				p.vy += 0.35 * step;
				p.vx *= 1 - 0.02 * step;
				p.vy *= 1 - 0.01 * step;
				p.x += p.vx * step;
				p.y += p.vy * step;
				p.angle += p.spin * step;
				p.wobble += p.wobbleSpeed * step;
				context.save();
				context.translate(p.x, p.y);
				context.rotate(p.angle);
				// The wobble narrows the rectangle, which reads as a piece flipping over.
				context.scale(Math.cos(p.wobble), 1);
				context.fillStyle = p.color;
				context.fillRect(-p.size / 2, -p.size / 3, p.size, (p.size * 2) / 3);
				context.restore();
			}
			if (elapsed < DURATION_MS) frame = requestAnimationFrame(draw);
			else done.current();
		};
		frame = requestAnimationFrame(draw);
		return () => cancelAnimationFrame(frame);
	}, []);

	return (
		<div
			aria-hidden="true"
			className="page-changes:[view-transition-name:confetti] pointer-events-none fixed inset-0 z-[60] h-full w-full overflow-hidden bg-transparent"
			data-confetti
			popover="manual"
			ref={layer}
		>
			<canvas className="h-full w-full" ref={ref} />
		</div>
	);
}
