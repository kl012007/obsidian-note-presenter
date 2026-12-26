import { App, Component } from "obsidian";
import { morph } from "./morph";
import { Slide } from "./parse";
import { Look } from "./settings";
import { SlideView } from "./slide";

/** Slides that stay loaded on each side of the current one. */
const KEEP = 2;

/** The size of a slide in its own pixels. The short side is always 720, so text has the same size in any shape. */
export function slideSize(ratio: string, w = 16, h = 9): { w: number; h: number } {
	if (ratio !== "auto") [w, h] = ratio.split(":").map(Number);
	const r = Math.min(2.4, Math.max(1 / 2.4, w / h || 16 / 9));
	return r >= 1 ? { w: Math.round(720 * r), h: 720 } : { w: 720, h: Math.round(720 / r) };
}

/** Shows one slide at a time, scaled to fill `host`. */
export class Deck extends Component {
	readonly stage: HTMLElement;
	slides: Slide[] = [];
	index = -1;
	/** Slide pixels to screen pixels. */
	scale = 1;
	private views = new Map<number, SlideView>();
	private look!: Look;
	private endMorph: (() => void) | null = null;

	constructor(private app: App, readonly host: HTMLElement, private path: string, private live: { manim: boolean; onChange: () => void }) {
		super();
		host.addClass("np-deck");
		this.stage = host.createDiv({ cls: "np-stage" });
	}

	onload() {
		const o = new ResizeObserver(() => this.resize());
		o.observe(this.host);
		this.register(() => { this.endMorph?.(); o.disconnect(); });
	}

	/** Replaces the slides, and keeps the ones that did not change as they are. */
	set(slides: Slide[], look: Look) {
		this.endMorph?.();
		const step = this.current?.step ?? 0;
		const same = this.look && JSON.stringify(look) === JSON.stringify(this.look);
		const key = (s?: Slide) => s && JSON.stringify([s.md, s.props, s.figures, s.spotlight]);
		for (const [i, v] of this.views) if (!same || key(slides[i]) !== key(v.slide)) this.drop(i);
		this.slides = slides;
		this.look = look;
		this.resize();
		if (this.index >= 0) this.go(Math.min(this.index, slides.length - 1), { step, instant: true });
	}

	get current() { return this.views.get(this.index); }

	private drop(i: number) {
		const v = this.views.get(i);
		if (!v) return;
		if (v.active) v.leave();
		this.removeChild(v);
		this.views.delete(i);
	}

	private view(i: number): SlideView {
		let v = this.views.get(i);
		if (!v) {
			v = this.addChild(new SlideView(this.app, this.slides[i], i, this.slides.length, this.look, this.path, this.stage));
			this.views.set(i, v);
			const { w, h } = this.logical();
			v.resize(w, h);
		}
		return v;
	}

	go(i: number, { step = 0, instant = false } = {}) {
		if (!this.slides.length) { this.index = -1; this.live.onChange(); return; }
		i = Math.max(0, Math.min(i, this.slides.length - 1));
		const before = this.current, back = i < this.index;
		this.endMorph?.();
		const next = this.view(i);
		this.index = i;
		next.showSteps(step);
		if (before !== next) {
			this.stage.querySelectorAll(".np-out, .np-in").forEach((e) => e.removeClasses(["np-out", "np-in"]));
			this.stage.toggleClass("is-back", back);
			if (before) {
				before.leave();
				before.el.removeClass("is-active");
			}
			// The slide that comes in decides. On the way back it is the one that leaves, so that it plays in reverse.
			const { transition, time } = (back && before ? before : next).look, wish = instant || !before ? "none" : transition;
			// A slide that is still being rendered has nothing to move yet.
			const morphs = wish === "morph" && next.el.isConnected && before!.el.isConnected;
			this.host.dataset.transition = wish === "morph" && !morphs ? "fade" : wish;
			next.el.toggleClass("np-morphed", morphs);
			next.el.addClass("is-active");
			if (morphs) {
				const old = before!.el;
				old.addClass("np-out");
				this.endMorph = morph(old, next.el, time * 1000, () => { this.endMorph = null; old.removeClass("np-out"); });
			} else if (before && !instant) { this.animate(before.el, "np-out"); this.animate(next.el, "np-in"); }
			next.enter(this.live.manim);
		} else if (!next.el.hasClass("is-active")) { next.el.addClass("is-active"); next.enter(this.live.manim); }
		// Have the neighbours ready, so that TikZ does not have to be waited for.
		for (const n of [i + 1, i - 1]) if (this.slides[n]) this.view(n);
		for (const n of Array.from(this.views.keys())) if (Math.abs(n - i) > KEEP && this.views.get(n) !== before) this.drop(n);
		this.live.onChange();
	}

	private animate(el: HTMLElement, cls: string) {
		el.addClass(cls);
		window.setTimeout(() => el.removeClass(cls), 520);
	}

	next() {
		const c = this.current;
		if (c && c.step < c.steps.length) { c.showSteps(c.step + 1); this.live.onChange(); }
		else if (this.index < this.slides.length - 1) this.go(this.index + 1);
		else return false;
		return true;
	}

	prev() {
		const c = this.current;
		if (c && c.step > 0) { c.showSteps(c.step - 1); this.live.onChange(); }
		else if (this.index > 0) this.go(this.index - 1, { step: Infinity });
	}

	private logical() { return slideSize(this.look.ratio, this.host.clientWidth, this.host.clientHeight); }

	resize() {
		const W = this.host.clientWidth, H = this.host.clientHeight;
		if (!W || !H || !this.look) return;
		this.endMorph?.();
		const { w, h } = this.logical();
		this.scale = Math.min(W / w, H / h);
		const s = this.stage.style;
		s.width = w + "px";
		s.height = h + "px";
		s.transform = `translate(-50%, -50%) scale(${this.scale})`;
		// Backgrounds reach past the slide to the edges of the screen.
		s.setProperty("--np-bleed-x", `${-Math.max(0, W / this.scale - w) / 2 - 1}px`);
		s.setProperty("--np-bleed-y", `${-Math.max(0, H / this.scale - h) / 2 - 1}px`);
		this.stage.toggleClass("is-tall", h > w);
		for (const v of this.views.values()) v.resize(w, h);
	}
}
