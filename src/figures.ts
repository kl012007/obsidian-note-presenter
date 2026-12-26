import { App } from "obsidian";
import { Figure, Slide } from "./parse";
import { isVideo, resolveMedia } from "./media";
import { nextId, rgbOf } from "./util";

/** What black and white become in a tinted picture, for one part of the colour. */
export const tintRange = (c: number) => [(c / 255) * 0.6, 0.72 + (c / 255) * 0.28];

type Box = { x: number; y: number; w: number; h: number };
interface Item { el: HTMLElement; box: (W: number, H: number, ratio: number) => Box; ratio: number; bleeds: boolean; tint: SVGElement | null }

const num = (v: unknown, or = NaN) => { const n = parseFloat(String(v ?? "")); return isFinite(n) ? n : or; };
/** An option that was turned off, such as band=none. */
export const isOff = (v: unknown) => /^(none|off|no|false)$/i.test(String(v));
const on = (v: unknown) => !!v && !isOff(v);
const SHADOW = "drop-shadow(0 6px 10px rgba(0, 0, 0, 0.45))";
/** How many small pictures there is room for on each side in the spotlight layout. */
const SIDE = 4;

/** Pictures and shapes that have a place of their own on a slide. The morph moves them from one slide to the next. */
export class Figures {
	private items: Item[] = [];
	private back: HTMLElement;
	private front: HTMLElement | null = null;
	private size = { w: 0, h: 0 };

	constructor(private app: App, private slide: HTMLElement, private data: Slide, private path: string) {
		this.back = slide.createDiv({ cls: "np-figs" });
		if (data.spotlight) this.cast();
		for (const f of data.figures) this.figure(f);
	}

	/** Layers in front of the text have to come after it. */
	finish() { if (this.front) this.slide.appendChild(this.front); }

	private add(kind: Figure["kind"], src: string, key: string, box: Item["box"], opts: { front?: boolean; tint?: string; tinted?: boolean; bleeds?: boolean; color?: string } = {}): HTMLElement {
		if (opts.front) this.front ??= createDiv({ cls: "np-figs is-front" });
		const el = (opts.front ? this.front! : this.back).createDiv({ cls: `np-fig is-${kind}`, attr: { "data-fig": key } });
		const item: Item = { el, box, ratio: 0, bleeds: !!opts.bleeds, tint: null };
		this.items.push(item);
		if (kind !== "img") { el.style.background = opts.color || "var(--np-accent)"; return el; }
		const url = resolveMedia(this.app, src, this.path);
		if (!url) { el.createSpan({ cls: "np-missing", text: `Not found: ${src}` }); item.ratio = 1; return el; }
		if (isVideo(url)) {
			const v = el.createEl("video", { attr: { src: url, loop: "", playsinline: "", preload: "auto" } });
			v.muted = true;
			v.addEventListener("loadedmetadata", () => { item.ratio = v.videoWidth / (v.videoHeight || 1); this.place(); });
			return el;
		}
		const img = el.createEl("img", { attr: { src: url, alt: "" } });
		const ready = () => { if (img.naturalWidth) { item.ratio = img.naturalWidth / img.naturalHeight; this.place(); } };
		img.addEventListener("load", ready);
		// SVG files without a size have no natural width.
		img.addEventListener("load", () => { if (!img.naturalWidth) { item.ratio = 1; this.place(); } });
		img.addEventListener("error", () => { el.empty(); el.createSpan({ cls: "np-missing", text: `Not found: ${src}` }); item.ratio = 1; item.tint = null; this.place(); });
		if (img.complete) ready();
		if (opts.tint) {
			// The picture in shades of one colour lies on top, so that the morph only has to fade it.
			const id = `np-tint-${nextId()}`, top = el.createEl("img", { cls: "np-tint", attr: { src: url, alt: "" } });
			el.style.color = opts.tint;
			top.style.filter = `url(#${id})`;
			if (!opts.tinted) top.style.opacity = "0";
			const svg = this.slide.createSvg("svg", { cls: "np-defs", attr: { width: 0, height: 0 } });
			item.tint = svg.createSvg("filter", { attr: { id, "color-interpolation-filters": "sRGB" } }).createSvg("feColorMatrix", { attr: { type: "matrix" } });
		}
		return el;
	}

	private figure({ kind, src, props: p }: Figure) {
		const x = num(p.x), y = num(p.y), w = num(p.w), h = num(p.h), cover = p.fit === "cover";
		const el = this.add(kind, src, String(p.id || src || kind), (W, H, ratio) => {
			let bw = (w * W) / 100, bh = (h * H) / 100;
			if (isNaN(bw) && isNaN(bh)) bh = H / 2;
			const r = kind === "img" ? ratio : 1;
			if (isNaN(bw)) bw = bh * r;
			else if (isNaN(bh)) bh = bw / r;
			const left = isNaN(x) ? (W - bw) / 2 : (x * W) / 100, top = isNaN(y) ? (H - bh) / 2 : (y * H) / 100;
			if (kind !== "img" || cover || isNaN(w) || isNaN(h)) return { x: left, y: top, w: bw, h: bh };
			// Both sides are given: the picture is as large as fits in there.
			const fw = Math.min(bw, bh * r), fh = fw / r;
			return { x: left + (bw - fw) / 2, y: top + (bh - fh) / 2, w: fw, h: fh };
		}, { front: on(p.front), tint: typeof p.tint === "string" && on(p.tint) ? p.tint : undefined, tinted: true, bleeds: kind === "box" && !num(p.rotate, 0), color: typeof p.color === "string" ? p.color : undefined });
		if (num(p.rotate, 0)) el.style.setProperty("rotate", `${num(p.rotate)}deg`);
		if (!isNaN(num(p.opacity))) el.style.opacity = String(Math.min(1, Math.max(0, num(p.opacity))));
		if (typeof p.id === "string") el.dataset.npId = p.id;
		if (on(p.round)) el.style.borderRadius = `${num(p.round, 24)}px`;
		if (on(p.shadow)) el.style.filter = SHADOW;
		if (on(p.flip)) el.addClass("is-flipped");
		if (cover) el.addClass("is-covering");
	}

	/** One large picture in the middle and the others as small ones in a row, which turn round by one with every slide. */
	private cast() {
		const { cast, pick } = this.data.spotlight!, n = cast.length, { props } = this.data;
		const color = (v: unknown) => typeof v === "string" && on(v) ? v : "";
		const band = color(props.band) || "var(--np-accent)", tint = isOff(props.tint) ? "" : color(props.tint) || (/gradient/i.test(band) ? "var(--np-accent)" : band);
		const lineup = pick < 0;
		this.slide.style.setProperty("--np-band", /gradient/i.test(band) ? "var(--np-accent)" : band);
		this.slide.toggleClass("is-lineup", lineup);
		if (!isOff(props.band)) this.add("box", "", "np-band", (W, H) => lineup ? { x: 0, y: H * 0.7, w: W, h: H * 0.3 } : W > H ? { x: W * 0.355, y: 0, w: W * 0.29, h: H } : { x: 0, y: H * 0.34, w: W, h: H * 0.25 }, { bleeds: true, color: band });
		const order = cast.map((_, i) => i).filter((i) => i !== pick);
		// The large one is on top of the others.
		if (!lineup) order.push(pick);
		for (const i of order) {
			let slot = lineup ? 0 : (i - pick + n) % n;
			if (slot > n / 2) slot -= n;
			const el = this.add("img", cast[i], `np-cast ${cast[i]}`, (W, H, r) => {
				const wide = W > H, fit = (cx: number, bottom: number, mw: number, mh: number) => { const w = Math.min(mw, mh * r), h = w / r; return { x: cx - w / 2, y: bottom - h, w, h }; };
				if (lineup) return fit(W * (0.05 + (0.9 * (i + 0.5)) / n), H * 0.96, (W * 0.9) / n * 0.96, H * (wide ? 0.54 : 0.4));
				if (!slot) return wide ? fit(W / 2, H, W * 0.4, H * 0.96) : fit(W / 2, H * 0.63, W * 0.9, H * 0.36);
				const step = wide ? 0.068 : 0.115, first = wide ? 0.235 : 0.115, s = Math.abs(slot);
				return fit(W * (0.5 + Math.sign(slot) * (first + (s - 1) * step)), H * 0.97, W * step * 0.9, H * (wide ? 0.14 : 0.08));
			}, { tint: tint || undefined, tinted: !lineup && slot !== 0 });
			el.dataset.slot = String(slot);
			if (!slot) el.style.filter = SHADOW;
			else if (Math.abs(slot) > SIDE) el.style.opacity = "0";
		}
	}

	place(w = this.size.w, h = this.size.h) {
		this.size = { w, h };
		if (!w || !h) return;
		for (const { el, box, ratio, bleeds, tint } of this.items) {
			const b = box(w, h, ratio || 1), s = el.style, near = 0.5;
			el.toggleClass("is-waiting", el.hasClass("is-img") && !ratio);
			// A shape that touches the edge of the slide goes on to the edge of the screen.
			const l = bleeds && b.x <= near, r = bleeds && b.x + b.w >= w - near, t = bleeds && b.y <= near, e = bleeds && b.y + b.h >= h - near;
			const more = (a: boolean, c: boolean, v: string) => a || c ? ` - ${+a + +c} * var(--np-bleed-${v}, 0px)` : "";
			s.left = `calc(${b.x}px${l ? " + var(--np-bleed-x, 0px)" : ""})`;
			s.top = `calc(${b.y}px${t ? " + var(--np-bleed-y, 0px)" : ""})`;
			s.width = `calc(${b.w}px${more(l, r, "x")})`;
			s.height = `calc(${b.h}px${more(t, e, "y")})`;
			if (tint && el.isConnected) {
				const [cr, cg, cb] = rgbOf(getComputedStyle(el).color), row = (c: number) => { const [low, high] = tintRange(c); return [0.299, 0.587, 0.114].map((k) => (k * (high - low)).toFixed(4)).join(" ") + ` 0 ${low.toFixed(4)}`; };
				tint.setAttribute("values", `${row(cr)} ${row(cg)} ${row(cb)} 0 0 0 1 0`);
				el.querySelector<HTMLElement>(".np-tint")!.dataset.npTint = [cr, cg, cb].join();
			}
		}
	}
}

const STAT = /^(.*?)[\s:]*(\d+(?:[.,]\d+)?)\s*(?:%|\/\s*(\d+))$/s;

/** Turns lists such as "- Speed: 80%" or "- Speed: 8/10" into bars. */
export function statBars(content: HTMLElement, color: unknown) {
	content.querySelectorAll<HTMLElement>("ul").forEach((ul) => {
		const items = Array.from(ul.children) as HTMLElement[], found = items.map((li) => li.querySelector("ul, ol, img, .math") ? null : STAT.exec(li.textContent!.trim()));
		if (!items.length || !found.every(Boolean)) return;
		ul.addClass("np-stats");
		if (typeof color === "string") ul.style.setProperty("--np-stat", color);
		items.forEach((li, i) => {
			const [, label, value, of] = found[i]!, part = Math.min(1, parseFloat(value.replace(",", ".")) / (parseFloat(of) || 100));
			const step = li.querySelector(".np-step");
			li.empty();
			if (step) li.append(step);
			if (label) li.createDiv({ cls: "np-stat-label", text: label });
			li.createDiv({ cls: "np-stat" }).createDiv({ cls: "np-stat-fill" }).style.width = `${Math.round(part * 1000) / 10}%`;
		});
	});
}
