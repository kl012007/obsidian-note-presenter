/** Things a pencil works like a finger on, because they are dragged or typed in. */
const HANDS_OFF = ".np-ui, input, select, textarea, iframe, webview, .manim-live-stage.is-interactive";
/** Here a tap is still a tap, and drawing starts once the pencil has moved. */
const TAPPABLE = "a, button, summary, video, audio, .manim-live, .callout.is-collapsible > .callout-title";
const FADE_MS = 500, PALM_MS = 500;

type Point = [number, number, number];

/** Drawing with a pencil straight on the slide, to show something. It goes away by itself. */
export class Ink {
	private canvas: HTMLCanvasElement;
	private pen: CanvasRenderingContext2D | null;
	private id = -1;
	/** Where the pencil went down on something that can be tapped. */
	private waiting: PointerEvent | null = null;
	private last: Point | null = null;
	private mid: Point | null = null;
	private lifted = -1e9;
	private drew = -1e9;
	private timer = 0;

	/** `stay` gives the seconds that ink stays, Infinity for until the slide changes, or 0 if the pencil doesn't draw now. */
	constructor(private root: HTMLElement, private stay: () => number) {
		const c = this.canvas = root.createEl("canvas", { cls: "np-ink" });
		this.pen = c.getContext("2d");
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
		this.canvas.removeClass("is-fading");
		this.pen?.clearRect(0, 0, this.canvas.width, this.canvas.height);
		this.canvas.toggleClass("is-drawn", false);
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
		const c = this.canvas, k = Math.min(2, window.devicePixelRatio || 1), w = Math.round(this.root.clientWidth * k), h = Math.round(this.root.clientHeight * k);
		window.clearTimeout(this.timer);
		if (c.hasClass("is-fading")) this.clear();
		if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
		c.addClass("is-drawn");
		try { this.root.setPointerCapture(this.id); } catch { /* Already lifted. */ }
		this.last = this.mid = this.point(e);
		this.line(this.last);
	}

	private point(e: PointerEvent): Point {
		const r = this.canvas.getBoundingClientRect();
		return [e.clientX - r.left, e.clientY - r.top, 2.5 + 5 * (e.pressure || 0.5)];
	}

	/** Adds one piece, a curve from middle to middle, so nothing has to be drawn again. */
	private line(p: Point) {
		const x = this.pen, a = this.mid, b = this.last;
		if (!x || !a || !b) return;
		const k = this.canvas.width / (this.root.clientWidth || 1), m: Point = [(b[0] + p[0]) / 2, (b[1] + p[1]) / 2, (b[2] + p[2]) / 2];
		x.setTransform(k, 0, 0, k, 0, 0);
		x.strokeStyle = "#ff3b5c";
		x.lineCap = x.lineJoin = "round";
		x.lineWidth = m[2];
		x.beginPath();
		x.moveTo(a[0], a[1]);
		x.quadraticCurveTo(b[0], b[1], m[0] + (p === b ? 0.1 : 0), m[1]);
		x.stroke();
		this.mid = m;
		this.last = p;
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
		const s = this.stay();
		if (!isFinite(s)) return;
		this.timer = window.setTimeout(() => {
			this.canvas.addClass("is-fading");
			this.timer = window.setTimeout(() => this.clear(), FADE_MS);
		}, s * 1000);
	}
}
