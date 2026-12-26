/** Things a pencil works like a finger on, because they are dragged or typed in. */
const HANDS_OFF = ".np-ui, input, select, textarea, iframe, webview, .manim-live-stage.is-interactive";
/** Here a tap is still a tap, and drawing starts once the pencil has moved. */
const TAPPABLE = "a, button, [role=button], summary, video, audio, .manim-live, .callout.is-collapsible > .callout-title";
const FADE_MS = 1400, PALM_MS = 500, COLOR = "#ff1040";
/** The halo is drawn this much smaller, and made bigger by the CSS. That makes the blur cheap. */
const HALO = 4;

type Point = [number, number, number];
/** A curve from a to m by way of b, and when it is gone. */
interface Piece { a: Point; b: Point; m: Point; end: number }

/** Drawing with a pencil straight on the slide, to show something. It goes away by itself. */
export class Ink {
	private canvas: HTMLCanvasElement;
	/** The line, and the halo behind it: `k` pixels for each CSS pixel, and how much wider it is. */
	private layers: { x: CanvasRenderingContext2D; k: number; more: number }[] = [];
	private fadeMs = FADE_MS;
	private id = -1;
	/** Where the pencil went down on something that can be tapped. */
	private waiting: PointerEvent | null = null;
	private last: Point | null = null;
	private mid: Point | null = null;
	private lifted = -1e9;
	private drew = -1e9;
	private timer = 0;
	private frame = 0;
	private life = 0;
	/** Oldest first. */
	private pieces: Piece[] = [];

	/** `stay` gives the seconds that each bit of ink stays, Infinity for until the slide changes, or 0 if the pencil doesn't draw now. */
	constructor(private root: HTMLElement, private stay: () => number) {
		const halo = root.createEl("canvas", { cls: "np-halo" }).getContext("2d");
		this.canvas = root.createEl("canvas", { cls: "np-ink" });
		const line = this.canvas.getContext("2d");
		if (line) this.layers.push({ x: line, k: 1, more: 0 });
		if (line && halo) this.layers.push({ x: halo, k: 1, more: 8 });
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

	/** The pencil draws, so a tap or swipe with it doesn't change the slide. */
	takes(e: PointerEvent) { return e.pointerType === "pen" && this.stay() > 0; }

	clear() {
		window.clearTimeout(this.timer);
		window.cancelAnimationFrame(this.frame);
		this.timer = this.frame = 0;
		this.pieces = [];
		this.paint(0);
		this.drawn(this.last !== null);
		// A line that is being drawn goes on from here.
		this.mid = this.last;
	}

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
		this.life = this.stay() * 1000;
		// After "until the next slide" was changed, or the other way round, the order would not be right.
		if (this.pieces.length && isFinite(this.pieces[0].end) !== isFinite(this.life)) this.clear();
		this.fadeMs = Math.min(FADE_MS, isFinite(this.life) ? this.life * 0.6 : FADE_MS);
		this.size();
		this.paint(performance.now());
		this.drawn(true);
		try { this.root.setPointerCapture(this.id); } catch { /* Already lifted. */ }
		this.last = this.mid = this.point(e);
		this.line(this.last);
	}

	private point(e: PointerEvent): Point {
		const r = this.canvas.getBoundingClientRect();
		return [e.clientX - r.left, e.clientY - r.top, 2.5 + 5 * (e.pressure || 0.5)];
	}

	/** Adds one piece, a curve from middle to middle, and draws only that. */
	private line(p: Point) {
		const a = this.mid, b = this.last;
		if (!a || !b) return;
		const m: Point = [(b[0] + p[0]) / 2 + (p === b ? 0.1 : 0), (b[1] + p[1]) / 2, (b[2] + p[2]) / 2];
		const piece: Piece = { a, b, m, end: performance.now() + this.life };
		this.pieces.push(piece);
		this.stroke(piece, 1);
		this.mid = m;
		this.last = p;
		this.wait();
	}

	/** Draws a piece on both layers. A see-through one first makes room for itself, so nothing gets darker where pieces overlap. */
	private stroke({ a, b, m }: Piece, alpha: number) {
		for (const { x, k, more } of this.layers) {
			x.setTransform(k, 0, 0, k, 0, 0);
			x.strokeStyle = COLOR;
			x.lineCap = x.lineJoin = "round";
			x.lineWidth = m[2] + more;
			x.beginPath();
			x.moveTo(a[0], a[1]);
			x.quadraticCurveTo(b[0], b[1], m[0], m[1]);
			if (alpha < 1) { x.globalCompositeOperation = "destination-out"; x.stroke(); x.globalCompositeOperation = "lighter"; }
			x.globalAlpha = alpha;
			x.stroke();
			x.globalAlpha = 1;
			x.globalCompositeOperation = "source-over";
		}
	}

	/** Sleeps until the oldest piece starts to go. */
	private wait() {
		if (this.timer || this.frame || !this.pieces.length) return;
		const ms = this.pieces[0].end - this.fadeMs - performance.now();
		if (isFinite(ms)) this.timer = window.setTimeout(() => { this.timer = 0; this.fade(); }, Math.max(0, ms));
	}

	/** Every piece has its own time, so a line goes in the order it was drawn. */
	private fade() {
		this.frame = 0;
		const now = performance.now(), gone = this.pieces.findIndex((p) => p.end > now);
		this.pieces.splice(0, gone < 0 ? this.pieces.length : gone);
		this.paint(now);
		if (!this.pieces.length) this.drawn(false);
		else if (this.pieces[0].end - now < this.fadeMs) this.frame = window.requestAnimationFrame(() => this.fade());
		else this.wait();
	}

	private paint(now: number) {
		for (const { x } of this.layers) { x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, x.canvas.width, x.canvas.height); }
		for (const p of this.pieces) {
			const t = Math.max(0, Math.min(1, (p.end - now) / this.fadeMs));
			this.stroke(p, t * t * (3 - 2 * t));
		}
	}

	private drawn(on: boolean) { for (const l of this.layers) l.x.canvas.toggleClass("is-drawn", on); }

	private size() {
		const w = this.root.clientWidth, h = this.root.clientHeight;
		this.layers.forEach((l, i) => {
			l.k = i ? 1 / HALO : Math.min(2, window.devicePixelRatio || 1);
			const c = l.x.canvas, cw = Math.round(w * l.k), ch = Math.round(h * l.k);
			if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
		});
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
		const all = e.getCoalescedEvents?.() ?? [];
		for (const p of all.length ? all : [e]) this.line(this.point(p));
	}

	private up(e: PointerEvent) {
		if (this.isPalm(e)) { e.stopPropagation(); return; }
		if (e.pointerId !== this.id) return;
		this.id = -1;
		this.waiting = null;
		this.lifted = e.timeStamp;
		if (!this.last) return;
		this.last = this.mid = null;
		this.drew = e.timeStamp;
	}
}
