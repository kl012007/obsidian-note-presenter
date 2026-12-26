import type { Deck } from "./deck";

type Stroke = [number, number][];

/** Freehand drawing on top of the slides. Each slide keeps its own strokes until the show ends. */
export class Pen {
	on = false;
	private canvas: HTMLCanvasElement;
	private strokes = new Map<number, Stroke[]>();
	private index = 0;

	constructor(private deck: Deck) {
		const c = this.canvas = deck.stage.createEl("canvas", { cls: "np-pen" });
		let stroke: Stroke | null = null;
		const at = (e: PointerEvent): [number, number] => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) / deck.scale, (e.clientY - r.top) / deck.scale]; };
		c.addEventListener("pointerdown", (e) => {
			if (!this.on || !e.isPrimary) return;
			c.setPointerCapture(e.pointerId);
			stroke = [at(e)];
			this.strokes.set(this.index, [...(this.strokes.get(this.index) || []), stroke]);
			this.draw();
		});
		c.addEventListener("pointermove", (e) => {
			if (!stroke) return;
			for (const p of e.getCoalescedEvents?.() ?? []) stroke.push(at(p));
			stroke.push(at(e));
			this.draw();
		});
		for (const t of ["pointerup", "pointercancel"]) c.addEventListener(t, () => { stroke = null; });
	}

	toggle() { this.on = !this.on; this.canvas.toggleClass("is-on", this.on); this.draw(); }
	clear() { this.strokes.delete(this.index); this.draw(); }
	show(index: number) { this.index = index; this.draw(); }

	private draw() {
		const c = this.canvas, w = this.deck.stage.offsetWidth, h = this.deck.stage.offsetHeight, k = Math.min(2, this.deck.scale * (window.devicePixelRatio || 1));
		const strokes = this.strokes.get(this.index) || [];
		c.toggleClass("is-empty", !strokes.length && !this.on);
		if (!strokes.length && !this.on) return;
		c.width = Math.round(w * k);
		c.height = Math.round(h * k);
		const x = c.getContext("2d");
		if (!x) return;
		x.scale(k, k);
		x.strokeStyle = x.fillStyle = "#ff3b5c";
		x.lineWidth = 5;
		x.lineCap = x.lineJoin = "round";
		for (const s of strokes) {
			x.beginPath();
			x.moveTo(...s[0]);
			for (const p of s) x.lineTo(...p);
			if (s.length === 1) x.lineTo(s[0][0] + 0.1, s[0][1]);
			x.stroke();
		}
	}
}
