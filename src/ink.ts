import { Dot, Glow } from "./glow";

/** Things a pencil works like a finger on, because they are dragged or typed in. */
const HANDS_OFF = ".np-ui, input, select, textarea, iframe, webview, .manim-live-stage.is-interactive";
/** Here a tap is still a tap, and drawing starts once the pencil has moved. */
const TAPPABLE = "a, button, [role=button], summary, video, audio, .manim-live, .callout.is-collapsible > .callout-title";
const PALM_MS = 500, COLOR = [1, 0.063, 0.25], HALO = 5, STRENGTH = 0.22;
/** Seconds that a bit of ink fades, and how many of them come on top of its time. */
const FADE = 2.4, AFTER = 1;
/** A line goes this much slower than it was drawn, up to so many seconds, so that less of it is going at any moment. */
const SLOWER = 0.4, SLOWER_MAX = 2;
/** Time as seconds since the start, small enough for the graphics chip to be exact. "Never" is far away. */
const START = performance.now(), NEVER = 1e6, seconds = (ms: number) => (ms - START) / 1000;

/** Drawing with a pencil straight on the slide, to show something. It goes away by itself. */
export class Ink {
	private canvas: HTMLCanvasElement;
	private glow: Glow;
	private id = -1;
	/** Where the pencil went down on something that can be tapped. */
	private waiting: PointerEvent | null = null;
	private last: Dot | null = null;
	private mid: Dot | null = null;
	private lifted = -1e9;
	private drew = -1e9;
	private timer = 0;
	private frame = 0;
	/** Seconds that a bit of ink stays, and how many of them it fades. */
	private life = 0;
	private fades = FADE;
	/** When the line was started, when its last point was made, and when that one is gone. */
	private started = 0;
	private made = 0;
	private ends = 0;

	/** `stay` gives the seconds that each bit of ink stays, Infinity for until the slide changes, or 0 if the pencil doesn't draw now. */
	constructor(private root: HTMLElement, private stay: () => number) {
		this.canvas = root.createEl("canvas", { cls: "np-ink" });
		this.glow = new Glow(this.canvas, COLOR, HALO, STRENGTH);
		// Before anything else on the slide sees them.
		const on = <K extends keyof HTMLElementEventMap>(type: K, run: (e: HTMLElementEventMap[K]) => void) => root.addEventListener(type, run, { capture: true, passive: false });
		on("pointerdown", (e) => this.down(e));
		on("pointermove", (e) => this.move(e));
		on("pointerup", (e) => this.up(e));
		on("pointercancel", (e) => this.up(e));
		on("click", (e) => { if (e.timeStamp - this.drew < 400 || this.isPalm(e)) { e.preventDefault(); e.stopPropagation(); } });
		// Otherwise a long slide would scroll, and pictures and links would be dragged along.
		on("touchmove", (e) => { if (this.id >= 0 && e.cancelable) e.preventDefault(); });
		for (const t of ["dragstart", "contextmenu", "selectstart"]) root.addEventListener(t, (e) => { if (this.id >= 0) e.preventDefault(); }, true);
	}

	get drawing() { return this.id >= 0; }

	/** The pencil draws, so a tap or swipe with it doesn't change the slide. */
	takes(e: PointerEvent) { return e.pointerType === "pen" && this.glow.ready && this.stay() > 0; }

	clear() {
		window.clearTimeout(this.timer);
		window.cancelAnimationFrame(this.frame);
		this.timer = this.frame = 0;
		this.glow.clear();
		this.draw();
		// A line that is being drawn goes on from here.
		this.mid = this.last;
	}

	close() { this.last = null; this.clear(); this.glow.close(); }

	/** A hand that rests on the screen while the pencil writes. */
	private isPalm(e: Event) {
		return (e as PointerEvent).pointerType === "touch" && (this.id >= 0 || e.timeStamp - this.lifted < PALM_MS);
	}

	private down(e: PointerEvent) {
		if (this.isPalm(e)) { e.stopPropagation(); return; }
		if (e.pointerType !== "pen" || e.button) return;
		const t = e.target as HTMLElement;
		if (!this.takes(e)) {
			// The pen tool draws. The hand still has to be ignored.
			if (!t.closest(".np-ui")) this.id = e.pointerId;
			return;
		}
		if (t.closest(HANDS_OFF)) return;
		this.id = e.pointerId;
		if (t.closest(TAPPABLE)) this.waiting = e; else this.begin(e);
	}

	private begin(e: PointerEvent) {
		const life = Math.min(NEVER, this.stay());
		// Otherwise the oldest piece would not be the first to go.
		if (life !== this.life) { this.clear(); this.ends = 0; }
		this.life = life;
		this.fades = Math.min(FADE, (life + AFTER) * 0.7);
		this.started = seconds(performance.now());
		try { this.root.setPointerCapture(this.id); } catch { /* Already lifted. */ }
		this.last = this.mid = this.point(e);
		this.glow.add(this.last, this.last);
		this.draw();
	}

	private point(e: PointerEvent, made = seconds(performance.now())): Dot {
		const r = this.canvas.getBoundingClientRect();
		this.made = made;
		this.ends = Math.max(this.ends, made + this.life + AFTER + Math.min(SLOWER_MAX, (made - this.started) * SLOWER));
		return [e.clientX - r.left, e.clientY - r.top, 1.25 + 2.5 * (e.pressure || 0.5), this.ends];
	}

	/** Adds a curve from middle to middle, in straight pieces too short to notice. */
	private line(p: Dot) {
		const a = this.mid, b = this.last;
		if (!a || !b || Math.hypot(p[0] - b[0], p[1] - b[1]) < 0.5) return;
		const mix = (p: Dot, q: Dot, t: number) => p.map((v, i) => v + (q[i] - v) * t) as Dot;
		const m = mix(b, p, 0.5), n = Math.max(1, Math.min(24, Math.ceil(Math.hypot(m[0] - a[0], m[1] - a[1]) / 4)));
		for (let i = 1, from = a; i <= n; i++) {
			const to = mix(mix(a, b, i / n), mix(b, m, i / n), i / n);
			this.glow.add(from, to);
			from = to;
		}
		this.mid = m;
		this.last = p;
	}

	/** Draws what there is now, and again whenever something changes. */
	private draw() {
		const now = seconds(performance.now());
		this.canvas.toggleClass("is-drawn", this.last !== null || !this.glow.empty);
		this.glow.draw(now, this.fades);
		if (this.glow.empty) { this.canvas.toggleClass("is-drawn", this.last !== null); return; }
		const wait = this.glow.next - this.fades - now;
		if (this.frame || this.timer || wait > NEVER / 2) return;
		if (wait > 0) this.timer = window.setTimeout(() => { this.timer = 0; this.draw(); }, wait * 1000);
		else this.frame = window.requestAnimationFrame(() => { this.frame = 0; this.draw(); });
	}

	private move(e: PointerEvent) {
		if (this.isPalm(e)) { e.stopPropagation(); return; }
		if (e.pointerId !== this.id) return;
		const from = this.waiting;
		if (from) {
			if (Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) < 8) return;
			this.waiting = null;
			this.begin(from);
		}
		if (!this.last) return;
		const some = e.getCoalescedEvents?.() ?? [], all = some.length ? some : [e];
		// Points come a few at a time. With one time for all of them, a line would fade in stripes.
		const now = seconds(performance.now()), since = Math.max(this.made, now - 0.05);
		all.forEach((p, i) => this.line(this.point(p, since + ((now - since) * (i + 1)) / all.length)));
		this.draw();
	}

	private up(e: PointerEvent) {
		if (this.isPalm(e)) { e.stopPropagation(); return; }
		if (e.pointerId !== this.id) return;
		this.id = -1;
		this.waiting = null;
		this.lifted = e.timeStamp;
		if (!this.last) return;
		// The curves stop halfway to the last point.
		if (this.mid) this.glow.add(this.mid, this.last);
		this.last = this.mid = null;
		this.drew = e.timeStamp;
		this.draw();
	}
}
