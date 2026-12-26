import { App, Component, MarkdownRenderer } from "obsidian";
import { Figures, isOff, statBars } from "./figures";
import { isSolid, isVideo, resolveMedia } from "./media";
import { Slide, arrange } from "./parse";
import { Look, slideLook } from "./settings";
import { mimeFor } from "./util";

const DRAWN = "img, video, iframe, webview, canvas, svg, .manim-live";
/** Buttons that are added to blocks. */
const ICON = ".svg-icon, .clickable-icon, [class*=\"-zoom\"], button:not(.manim-live *)";
/** These are still empty when the slide is first laid out. */
const PENDING = ".block-language-tikz, .block-language-mermaid, .mermaid";
/** Blocks that lay out their own content, so a picture in them is part of the text. */
const TEXTUAL = "ul, ol, table, pre, blockquote, .callout, .math-block, mjx-container, .markdown-embed, h1, h2, h3, h4, h5, h6";
/** Obsidian notes are about 700 px wide and slides 1280, so a width set for the note is scaled to match. */
const NOTE_TO_SLIDE = 1.6;

export const youtubeId = (url: string) => (/youtu/.test(url) && /(?:[?&]v=|\/embed\/|\/shorts\/|youtu\.be\/)([\w-]{11})/.exec(url)?.[1]) || "";
export const vimeoId = (url: string) => /^https?:\/\/(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d+)/.exec(url)?.[1] || "";

export class SlideView extends Component {
	readonly el: HTMLElement;
	readonly look: Look;
	readonly ready: Promise<void>;
	steps: HTMLElement[] = [];
	step = 0;
	private wanted = 0;
	active = false;
	/** What still has to start by itself, because it was not there yet when the slide opened. */
	private due = { video: false, manim: false };
	private inSight: IntersectionObserver | null = null;
	private content: HTMLElement;
	private figures: Figures | null = null;
	private cols: HTMLElement[] = [];
	private refit = 0;
	private size = { w: 0, h: 0 };

	constructor(private app: App, readonly slide: Slide, readonly index: number, private total: number, deckLook: Look, private path: string, private parent: HTMLElement) {
		super();
		this.look = slideLook(deckLook, slide.props);
		const { props } = slide;
		this.el = createDiv({ cls: "np-slide", attr: { "data-theme": this.look.theme, "data-layout": String(props.layout || "auto"), "data-align": this.look.align, "data-tint": index % 4 } });
		if (typeof props.class === "string") this.el.addClasses(props.class.split(/[\s,.]+/).filter(Boolean));
		this.el.toggleClass("np-motion", this.look.motion);
		this.background();
		if (slide.figures.length || slide.spotlight) this.figures = new Figures(app, this.el, slide, path);
		this.content = this.el.createDiv({ cls: "np-content markdown-rendered" });
		this.figures?.finish();
		if (this.look.footer) this.el.createDiv({ cls: "np-footer", text: this.look.footer });
		if (this.look.numbers) this.el.createDiv({ cls: "np-number", text: String(index + 1) });
		this.ready = this.render();
	}

	private background() {
		const el = this.el.createDiv({ cls: "np-bg" });
		const bg = this.slide.props.bg ?? this.slide.props.background;
		if (typeof bg !== "string") return;
		const isFile = /^!?\[\[|^(https?|data):/i.test(bg) || !!mimeFor(bg) || isVideo(bg);
		if (!isFile) { el.style.background = bg; return; }
		const src = resolveMedia(this.app, bg, this.path);
		if (!src) return;
		if (isVideo(src)) {
			const v = el.createEl("video", { attr: { src, loop: "", playsinline: "", preload: "auto" } });
			v.muted = true;
		} else el.createEl("img", { attr: { src } });
		// A scrim keeps text readable on a busy picture.
		const dim = parseFloat(String(this.slide.props.dim ?? "0.45"));
		el.createDiv({ cls: "np-dim" }).style.opacity = String(Math.min(1, Math.max(0, isFinite(dim) ? dim : 0)));
		this.el.addClass("has-media-bg");
	}

	private async render() {
		// Rendered while detached and added in one step: TikZJax loses diagrams that enter the page twice.
		const layout = String(this.slide.props.layout || "auto");
		const { spotlight } = this.slide;
		const { head, cells, kind } = spotlight && spotlight.pick >= 0 ? { head: "", cells: [spotlight.before, spotlight.after], kind: "spotlight" } : arrange(this.slide.md, layout === "auto");
		const draw = (md: string, to: HTMLElement) => md.trim() ? MarkdownRenderer.render(this.app, md, to, this.path, this) : Promise.resolve();
		if (kind === "stack") await draw(cells[0], this.content);
		else {
			await draw(head, this.content);
			const row = this.content.createDiv({ cls: `np-cols is-${kind}` });
			if (kind === "grid") row.style.setProperty("--np-n", String(cells.length < 4 ? cells.length : Math.ceil(Math.sqrt(cells.length))));
			this.cols = cells.map(() => row.createDiv({ cls: "np-col" }));
			await Promise.all(cells.map((c, i) => draw(c, this.cols[i])));
		}
		// Something that is a block by itself gets a box around it, so that the free space can be measured.
		this.blocks().filter((b) => b.matches(DRAWN)).forEach((b) => { const box = createDiv(); b.replaceWith(box); box.appendChild(b); });
		const { bars } = this.slide.props;
		if ((bars || spotlight) && !isOff(bars)) statBars(this.content, bars);
		this.names();
		this.captions();
		this.findSteps();
		this.parent.appendChild(this.el);
		// Colours are only known from here on.
		this.figures?.place();
		this.prepare();
		this.fit();
		const again = () => this.fitSoon();
		// Diagrams, pictures and embedded notes arrive later.
		const seen = new MutationObserver((all) => {
			// Some diagrams get their style again after they are drawn, which drops the size they had here.
			const lost = (e: Node) => e instanceof SVGSVGElement && !!e.closest(".np-media") && !e.closest(".manim-live") && !e.closest(ICON) && !e.parentElement?.closest("svg") && !e.style.width;
			// The morph wraps words for a moment, which changes nothing about the layout.
			const words = (m: MutationRecord) => [...Array.from(m.addedNodes), ...Array.from(m.removedNodes)].every((n) => n.nodeType === 3 || (n as HTMLElement).className === "np-words");
			if (all.some((m) => m.type === "childList" ? !words(m) : lost(m.target))) again();
		});
		seen.observe(this.content, { childList: true, subtree: true, attributes: true, attributeFilter: ["style"] });
		this.register(() => { seen.disconnect(); window.cancelAnimationFrame(this.refit); this.el.remove(); });
		for (const type of ["load", "loadedmetadata", "toggle"]) this.content.addEventListener(type, again, true);
		// A scene that was started by hand or with P no longer has to start by itself.
		this.content.addEventListener("click", (e) => { if ((e.target as Element).closest(".manim-live")) this.due.manim = false; }, true);
		this.autoplay(true);
	}

	/** Notes which pictures are photos and which are figures without a background, for the morph. */
	private photos() {
		this.el.querySelectorAll<HTMLImageElement>("img:not([data-np-solid])").forEach((img) => {
			img.dataset.npSolid = "";
			void isSolid(img.src).then((v) => { if (v !== null) img.dataset.npSolid = v ? "yes" : "no"; });
		});
	}

	/** Puts the name from ^name on the block it belongs to, for the morph. */
	private names() {
		this.content.querySelectorAll<HTMLElement>(".np-id").forEach((s) => {
			const name = /np-id-([\w-]+)/.exec(s.className)?.[1] || "", p = s.closest<HTMLElement>("li, p, h1, h2, h3, h4, h5, h6, td, th") || s.parentElement!;
			s.remove();
			const alone = !p.textContent?.trim() && !p.querySelector(DRAWN), e = alone ? p.previousElementSibling as HTMLElement | null : p;
			if (alone) p.remove();
			if (e) e.dataset.npId = name;
		});
	}

	/** Text right under or above a picture, without a blank line in between, is its caption. */
	private captions() {
		for (const p of this.blocks()) {
			if (!p.matches("p")) continue;
			const nodes = Array.from(p.childNodes).filter((n) => !(n instanceof HTMLBRElement) && (n.nodeType !== 3 || n.nodeValue?.trim()));
			const pic = nodes.map((n) => n instanceof HTMLElement && n.matches("img, video, .image-embed, .video-embed, .media-embed, .external-embed"));
			const k = pic.lastIndexOf(true) + 1, before = !pic[0];
			if (!k || k === nodes.length && !before) continue;
			const text = before ? nodes.slice(0, pic.indexOf(true)) : nodes.slice(k);
			if (text.length + pic.filter(Boolean).length !== nodes.length) continue;
			const c = createEl("p", { cls: "np-caption" });
			c.append(...text);
			p.querySelectorAll(":scope > br").forEach((e) => e.remove());
			if (before) p.before(c); else p.after(c);
		}
	}

	private findSteps() {
		const marked = Array.from(this.content.querySelectorAll(".np-step")).map((s) => { const li = s.closest<HTMLElement>("li"); s.remove(); return li; });
		const items = this.look.steps ? Array.from(this.content.querySelectorAll<HTMLElement>("li")).filter((li) => !li.closest(".footnotes, .markdown-embed")) : marked;
		this.steps = Array.from(new Set(items.filter((li): li is HTMLElement => !!li)));
		this.showSteps(this.wanted);
	}

	showSteps(n: number) {
		// The slide may still be rendering, so its steps are not known yet.
		this.wanted = n;
		this.step = Math.max(0, Math.min(n, this.steps.length));
		this.steps.forEach((e, i) => { e.toggleClass("np-hidden", i >= this.step); e.toggleClass("np-current", i === this.step - 1); });
	}

	private blocks(): HTMLElement[] {
		return [this.content, ...this.cols].flatMap((c) => Array.from(c.children) as HTMLElement[]).filter((e) => !e.hasClass("np-cols"));
	}

	/** Fixes links that Obsidian shows as broken pictures, and marks blocks that hold nothing but media. */
	private prepare() {
		this.photos();
		this.content.querySelectorAll<HTMLImageElement>("img").forEach((img) => {
			const src = img.getAttribute("src") || "", vimeo = vimeoId(src);
			if (vimeo) img.replaceWith(createEl("iframe", { cls: "external-embed", attr: { src: `https://player.vimeo.com/video/${vimeo}`, allow: "autoplay; fullscreen; picture-in-picture", allowfullscreen: "" } }));
			else if (isVideo(src)) {
				const v = createEl("video", { attr: { src, controls: "", preload: "metadata" } });
				if (img.hasAttribute("width")) v.setAttribute("width", img.getAttribute("width")!);
				img.replaceWith(v);
			}
		});
		this.content.querySelectorAll("video").forEach((v) => { v.setAttribute("playsinline", ""); });
		const blocks = this.blocks();
		blocks.forEach((b, i) => {
			b.style.setProperty("--np-i", String(i));
			b.toggleClass("np-media", isMedia(b));
		});
		this.content.querySelector(".np-cols")?.toggleClass("has-media", blocks.some((b) => b.hasClass("np-media")));
		this.cols.forEach((c) => c.toggleClass("has-media", !!c.querySelector(":scope > .np-media")));
		const shown = blocks.filter((b) => !b.hasClass("np-caption")), layout = this.el.dataset.layout;
		// A small heading right before a big one is a kicker.
		blocks.forEach((b) => b.toggleClass("np-kicker", b.matches("h4, h5, h6") && !!b.nextElementSibling?.matches("h1, h2, h3")));
		const words = !this.cols.length && blocks.length <= 4 && blocks.every((b) => b.matches("h1, h2, h3, h4, h5, h6, p") && !b.querySelector(DRAWN));
		const cover = words && blocks.some((b) => b.matches("h1")), section = words && blocks.every((b) => !b.matches("p"));
		this.el.toggleClass("is-bare", shown.length === 1 && blocks.length === 1 && shown[0].hasClass("np-media"));
		this.el.toggleClass("is-cover", layout === "cover" || (layout === "auto" && cover));
		this.el.toggleClass("is-section", layout === "section" || (layout === "auto" && section && !cover));
	}

	private fitSoon() {
		window.cancelAnimationFrame(this.refit);
		this.refit = window.requestAnimationFrame(() => { this.prepare(); this.fit(); this.autoplay(true); });
	}

	resize(w: number, h: number) {
		if (this.size.w === w && this.size.h === h) return;
		this.size = { w, h };
		this.figures?.place(w, h);
		if (this.el.isConnected) this.fit();
	}

	/** Makes text smaller until everything fits, then gives the space that is left to pictures and videos. */
	fit() {
		const c = this.content;
		if (!c.isConnected || !c.clientWidth) return;
		const media = this.blocks().filter((b) => b.hasClass("np-media"));
		const free = media.filter((b) => !fixedWidth(b));
		// Measure without the media, which would otherwise ask for its natural size.
		media.forEach((b) => mediaIn(b).forEach((e) => { for (const p of ["width", "height"]) e.style.setProperty(p, "0px", "important"); }));
		media.filter((b) => fixedWidth(b)).forEach((b) => { const pad = 2 * parseFloat(getComputedStyle(c).paddingTop); size(b, c.clientWidth - pad, c.clientHeight - pad); });
		c.removeClass("is-scrolling");
		c.addClass("is-measuring");
		const wide = Array.from(c.querySelectorAll<HTMLElement>("table, mjx-container")).filter((e) => !e.parentElement?.closest("table, mjx-container"));
		const fits = (k: number) => {
			c.style.setProperty("--np-k", String(k));
			return [c, ...this.cols].every((e) => e.scrollHeight <= e.clientHeight + 1);
		};
		wide.forEach((e) => { e.style.fontSize = ""; });
		let k = 1;
		if (!fits(1)) {
			let lo = 0.4, hi = 1;
			for (let i = 0; i < 7; i++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
			k = lo;
		}
		const scrolls = !fits(k);
		wide.forEach((e) => {
			let around = e.parentElement!;
			// Inline elements have no width of their own.
			while (around !== c && !around.clientWidth) around = around.parentElement!;
			const box = around === c ? c.clientWidth - 2 * parseFloat(getComputedStyle(c).paddingLeft) : around.clientWidth, inner = e.querySelector<HTMLElement>("mjx-math") || e, w = Math.max(inner.offsetWidth, inner.scrollWidth);
			if (box > 20 && w > box + 1) e.style.fontSize = `${Math.max(0.3, (box / w) * 0.98)}em`;
		});
		c.removeClass("is-measuring");
		c.toggleClass("is-scrolling", scrolls);
		const room = free.map((b) => [b.clientWidth, b.clientHeight]);
		free.forEach((b, i) => size(b, room[i][0], room[i][1]));
	}

	private manim = () => Array.from(this.content.querySelectorAll<HTMLElement>(".manim-live"));

	enter(manim: boolean) {
		this.active = true;
		this.el.querySelectorAll<HTMLVideoElement>(".np-bg video, .np-fig video").forEach((v) => { v.play().catch(() => {}); });
		this.due = { video: this.look.autoplay, manim };
		this.autoplay(false);
	}

	/** Starts the first video and Manim scene, once. Whatever is not there yet is tried again when it arrives. */
	private autoplay(late: boolean) {
		if (!this.active || !this.el.isConnected) return;
		const v = this.due.video && this.content.querySelector("video"), m = this.due.manim && this.manim()[0];
		if (v) { this.due.video = false; play(v); }
		if (!m || this.inSight) return;
		const start = () => { if (this.due.manim && !isRunning(m)) manimButton(m)?.click(); this.due.manim = false; };
		if (!late) { start(); return; }
		// Manim Live stops a scene that is off screen when it first looks, such as on a slide that is still moving in.
		this.inSight = new IntersectionObserver((all) => { if (all.some((e) => e.isIntersecting)) { this.looked(); start(); } }, { threshold: 0.01 });
		this.inSight.observe(m.querySelector(".manim-live-stage") || m);
	}

	private looked() { this.inSight?.disconnect(); this.inSight = null; }

	leave() {
		this.active = false;
		this.due = { video: false, manim: false };
		this.looked();
		this.el.querySelectorAll("video, audio").forEach((v) => (v as HTMLMediaElement).pause());
		this.manim().forEach((m) => { if (isRunning(m)) manimButton(m)?.click(); });
		// There is no other way to stop a player from another site.
		this.content.querySelectorAll("iframe, webview").forEach((f) => { const src = f.getAttribute("src"); if (src && (youtubeId(src) || vimeoId(src))) f.setAttribute("src", src); });
	}

	/** Plays or stops a video or Manim scene: the first one, if none is given. */
	togglePlay(e?: HTMLElement) {
		const m = e || this.content.querySelector<HTMLElement>("video, .manim-live");
		if (m instanceof HTMLVideoElement) { if (m.paused) play(m); else m.pause(); }
		else if (m) manimButton(m)?.click();
	}
}

const manimButton = (m: HTMLElement) => m.querySelector<HTMLButtonElement>(".manim-live-button");
const isRunning = (m: HTMLElement) => !!m.querySelector(".manim-live-status")?.textContent;

function play(v: HTMLVideoElement | null) {
	// Phones only let a video with sound start from a tap.
	v?.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
}

/** The parts of a block that get a size, without anything inside them. */
const mediaIn = (b: HTMLElement) => [b, ...Array.from(b.querySelectorAll<HTMLElement>(DRAWN))].filter((e) => e.matches(DRAWN) && !e.parentElement?.closest(DRAWN) && !e.closest(ICON));

const fixedWidth = (b: HTMLElement) => mediaIn(b).some((e) => +(e.getAttribute("width") || e.closest("[width]")?.getAttribute("width") || 0) > 0 && e.matches("img, video"));

function isMedia(b: HTMLElement): boolean {
	if (b.matches(TEXTUAL) || Array.from(b.querySelectorAll(TEXTUAL)).some((e) => !e.closest(DRAWN))) return false;
	const drawn = mediaIn(b);
	if (!drawn.length) return b.matches(PENDING);
	if (drawn.some((e) => e.matches(".manim-live"))) return true;
	const copy = b.cloneNode(true) as HTMLElement;
	copy.querySelectorAll(DRAWN + ", .edit-block-button").forEach((e) => e.remove());
	return !copy.textContent?.trim();
}

function ratioOf(e: HTMLElement): { ratio: number; natural: number } {
	if (e instanceof HTMLImageElement && e.naturalWidth) return { ratio: e.naturalWidth / e.naturalHeight, natural: e.naturalWidth * 3 };
	if (e instanceof HTMLVideoElement && e.videoWidth) return { ratio: e.videoWidth / e.videoHeight, natural: Infinity };
	if (e instanceof HTMLCanvasElement && e.height) return { ratio: e.width / e.height, natural: Infinity };
	if (e instanceof SVGSVGElement) {
		const b = (e as SVGSVGElement).viewBox.baseVal, num = (a: string) => parseFloat((e as Element).getAttribute(a) || "") || 0;
		const w = b?.width || num("width"), h = b?.height || num("height");
		// Diagrams are drawn for a note, so let them grow with the text, but not until one circle fills the slide.
		if (w && h) return { ratio: w / h, natural: w * 3 };
	}
	return { ratio: 16 / 9, natural: Infinity };
}

function size(block: HTMLElement, w: number, h: number) {
	const items = mediaIn(block);
	const row = w >= h, gap = 24, n = items.length;
	const aw = row ? (w - gap * (n - 1)) / n : w, ah = row ? h : (h - gap * (n - 1)) / n;
	block.toggleClass("is-stacked", !row);
	for (const e of items) {
		const bar = e.matches(".manim-live") ? 56 : 0;
		const { ratio, natural } = ratioOf(e);
		const asked = +(e.getAttribute("width") || e.closest("[width]")?.getAttribute("width") || 0);
		const limit = asked > 0 && e.matches("img, video") ? asked * NOTE_TO_SLIDE : natural;
		const width = Math.max(1, Math.floor(Math.min(aw, (ah - bar) * ratio, limit)));
		e.style.setProperty("max-width", "none", "important");
		e.style.setProperty("max-height", "none", "important");
		e.style.setProperty("width", width + "px", "important");
		e.style.setProperty("height", Math.floor(width / ratio) + bar + "px", "important");
	}
}
