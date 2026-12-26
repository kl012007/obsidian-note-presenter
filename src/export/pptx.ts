import JSZip from "jszip";
import PptxGenJS from "pptxgenjs";
import { Look } from "../settings";
import { bufToBase64, Progress, rgbOf } from "../util";
import { PageDoc } from "./page";
import { Box, boxOf, canvasBytes, drawSheet, freeCanvas } from "./raster";
import { Media } from "./snapshot";

type Run = PptxGenJS.TextProps;
type Opts = PptxGenJS.TextPropsOptions;
type Slide = PptxGenJS.Slide;

const IN = 1 / 96, PT = 0.75;
const INLINE = "a, abbr, b, br, cite, code, del, em, i, input, ins, kbd, mark, q, s, small, span, strong, sub, sup, u, wbr";
const PICTURES = "img, svg, canvas, mjx-container, .math";

interface Color { hex: string; clear: number }
/** Any CSS colour, including the newer notations, as PowerPoint wants it. */
function color(css: string): Color {
	const [r, g, b, a] = rgbOf(css);
	return { hex: [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase(), clear: Math.round(100 - (a / 255) * 100) };
}

/** A font that is on the computer that opens the file. Web fonts and "system-ui" are not. */
function fontFace(family: string): string {
	const names = family.split(",").map((f) => f.trim().replace(/^["']|["']$/g, ""));
	for (const f of names) {
		if (/^(ui-)?monospace$/i.test(f) || /mono|menlo|consolas|courier/i.test(f)) return "Courier New";
		if (/^(ui-)?serif$/i.test(f)) return "Georgia";
		if (/^(ui-)?sans-serif$|^system-ui$|^-apple-system$|^inter$/i.test(f)) return "Arial";
		if (/^(arial|arial black|calibri|cambria|georgia|helvetica|helvetica neue|impact|palatino|segoe ui|times new roman|trebuchet ms|verdana)$/i.test(f)) return f;
	}
	return "Arial";
}

/**
 * Names for the pictures of every slide. PowerPoint's Morph turns an object into the one with the same name on the next slide,
 * so a picture keeps its name from slide to slide, and one that takes its place gets it too. This follows the rules in morph.ts.
 */
function pictureNames(sheets: HTMLElement[]): Map<Element, string> {
	const out = new Map<Element, string>();
	let count = 0, before: { e: HTMLElement; name: string }[] = [];
	const idOf = (e: Element) => e.closest<HTMLElement>("[data-np-id]")?.dataset.npId || "", srcOf = (e: Element) => (e.matches("img") ? e : e.querySelector("img"))?.getAttribute("src") || "";
	const isBg = (e: Element) => !!e.closest(".np-bg"), size = (e: HTMLElement) => e.offsetWidth * e.offsetHeight;
	const solid = (e: Element) => { const i = e.matches("img") ? e as HTMLElement : e.querySelector<HTMLElement>("img"); return i?.dataset.npSolid ? i.dataset.npSolid === "yes" : /^data:image\/jpeg/.test(srcOf(e)); };
	for (const sheet of sheets) {
		const now = Array.from(sheet.querySelectorAll<HTMLElement>(".np-fig.is-img, .np-content img, .np-bg > img")).filter((e) => srcOf(e)), old = [...before], names = new Map<HTMLElement, string>();
		const take = (e: HTMLElement, o: { e: HTMLElement; name: string }) => { names.set(e, o.name); old.splice(old.indexOf(o), 1); };
		for (const test of [(x: Element, y: Element) => !!idOf(x) && idOf(x) === idOf(y), (x: Element, y: Element) => srcOf(x) === srcOf(y)])
			for (const e of now) { const o = names.has(e) ? undefined : old.find((x) => test(x.e, e)); if (o) take(e, o); }
		// Two backgrounds blend into each other as a whole.
		const both = now.some(isBg) && before.some((o) => isBg(o.e)), free = (e: HTMLElement, photo: boolean) => !idOf(e) && !(both && isBg(e)) && (solid(e) || isBg(e)) === photo;
		for (const photo of [true, false]) {
			const l = now.filter((e) => !names.has(e) && free(e, photo)), r = old.filter((o) => free(o.e, photo));
			if (l.length !== r.length) { l.sort((x, y) => size(y) - size(x)); r.sort((x, y) => size(y.e) - size(x.e)); }
			l.slice(0, r.length).forEach((e, i) => take(e, r[i]));
		}
		for (const e of now) if (!names.has(e)) names.set(e, `!!picture ${++count}`);
		names.forEach((name, e) => out.set(e, name));
		before = now.map((e) => ({ e, name: names.get(e)! }));
	}
	return out;
}

const at = (b: Box, slack = 0) => ({ x: b.x * IN, y: b.y * IN, w: (b.w + slack) * IN, h: b.h * IN });

export interface PptxInput { p: PageDoc; notes: string[]; media: Map<string, Media>; title: string; author: string; editable: boolean; scale: number; transitions: Pick<Look, "transition" | "time">[] }

export async function makePptx({ p, notes, media, title, author, editable, scale, transitions }: PptxInput, progress: Progress, warn: (s: string) => void): Promise<Blob> {
	const pptx = new PptxGenJS();
	pptx.defineLayout({ name: "deck", width: p.w * IN, height: p.h * IN });
	pptx.layout = "deck";
	pptx.title = title;
	pptx.author = pptx.company = author || "Note Presenter";
	const draw: Draw = async (sheet, pick, box) => {
		const c = await drawSheet(p, sheet, scale, pick, box);
		// A full slide or its background has no see-through parts, and as a photo it is much smaller.
		const full = !box, bytes = await canvasBytes(c, full ? "image/jpeg" : "image/png", 0.92);
		freeCanvas(c);
		return `data:image/${full ? "jpeg" : "png"};base64,${bufToBase64(bytes)}`;
	};
	const pictures = pictureNames(p.sheets);
	for (let i = 0; i < p.sheets.length; i++) {
		progress.check();
		progress.set(`Making slide ${i + 1} of ${p.sheets.length}…`);
		const slide = pptx.addSlide(), sheet = p.sheets[i];
		if (editable) await new Editable(p, sheet, slide, media, draw, warn, scale, pictures).build();
		else {
			slide.addImage({ data: await draw(sheet), x: 0, y: 0, w: p.w * IN, h: p.h * IN });
			sheet.querySelectorAll<HTMLElement>("[data-np-media]").forEach((e) => addMedia(slide, sheet, e, media, warn));
			// Links lie on top as empty boxes.
			const o = sheet.getBoundingClientRect();
			sheet.querySelectorAll<HTMLAnchorElement>("a[href^=http], a[href^=mailto]").forEach((a) => {
				for (const r of Array.from(a.getClientRects())) slide.addText([{ text: " ", options: { hyperlink: { url: a.href }, transparency: 100 } }], { ...at({ x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height }), margin: 0 });
			});
		}
		if (notes[i]) slide.addNotes(notes[i]);
	}
	progress.set("Saving…");
	return tidy(await pptx.write({ outputType: "arraybuffer" }) as ArrayBuffer, transitions);
}

const P14 = 'xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main"';
/** Newer effects are wrapped, so that older programs show a fade in their place. */
const newer = (needs: string, ns: string, effect: string, ms: number) => `<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice ${ns} Requires="${needs}"><p:transition spd="slow" ${P14} p14:dur="${ms}">${effect}</p:transition></mc:Choice><mc:Fallback><p:transition spd="slow"><p:fade/></p:transition></mc:Fallback></mc:AlternateContent>`;
const TRANSITION: Record<Look["transition"], string> = {
	none: "",
	fade: '<p:transition spd="med"><p:fade/></p:transition>',
	slide: '<p:transition spd="med"><p:push dir="l"/></p:transition>',
	zoom: '<p:transition spd="med"><p:zoom dir="in"/></p:transition>',
	flip: newer("p14", P14, '<p14:flip dir="l"/>', 800).replace(`${P14} p14:dur`, "p14:dur"),
	morph: newer("p159", 'xmlns:p159="http://schemas.microsoft.com/office/powerpoint/2015/09/main"', '<p159:morph option="byWord"/>', 1200),
};

/** Adds the transitions. The library also repeats the paragraph settings before every run, which the file format does not allow. */
async function tidy(data: ArrayBuffer, transitions: PptxInput["transitions"]): Promise<Blob> {
	const zip = await JSZip.loadAsync(data);
	for (const f of zip.file(/^ppt\/slides\/slide\d+\.xml$/)) {
		const xml = await f.async("string");
		const { transition, time } = transitions[Number(/(\d+)\.xml$/.exec(f.name)![1]) - 1] || { transition: "none", time: 1 };
		const effect = TRANSITION[transition].replace('dur="1200"', `dur="${Math.round(time * 1000)}"`);
		zip.file(f.name, xml.replace(/(<\/a:r>|<a:br\/>)<a:pPr\b[^>]*?(?:\/>|>.*?<\/a:pPr>)/gs, "$1").replace("</p:clrMapOvr>", (s) => s + effect));
	}
	return zip.generateAsync({ type: "blob", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
}

/** Adds a video that plays, or a picture that links to it. Returns false for an ordinary picture. */
function addMedia(slide: Slide, sheet: HTMLElement, e: HTMLElement, media: Map<string, Media>, warn: (s: string) => void, placed = false): boolean {
	const m = media.get(e.dataset.npMedia || "");
	if (!m || (m.background && !placed)) return false;
	const box = at(boxOf(sheet, e));
	if (m.data && m.mime) {
		const extn = ({ "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "video/ogg": "ogv" } as Record<string, string>)[m.mime] || "mp4";
		if (extn === "webm" || extn === "ogv") warn(`PowerPoint may not play .${extn} videos. MP4 works everywhere.`);
		slide.addMedia({ type: "video", data: `data:${m.mime};base64,${bufToBase64(m.data)}`, extn, cover: m.poster, ...box });
	} else slide.addImage({ data: m.poster, ...box, hyperlink: { url: m.url! } });
	return true;
}

type Draw = (sheet: HTMLElement, pick?: Element[], box?: Box) => Promise<string>;

/** Rebuilds a slide from text boxes, tables and pictures, each where the browser put it. */
class Editable {
	constructor(private p: PageDoc, private sheet: HTMLElement, private slide: Slide, private media: Map<string, Media>, private draw: Draw, private warn: (s: string) => void, private scale: number, private pictures: Map<Element, string>) {}

	private css = (e: Element, pseudo?: string) => this.p.win.getComputedStyle(e, pseudo);

	/** A colour without transparency, for the places where PowerPoint has none. */
	private solid(css: string): string {
		const c = color(css), back = color(this.css(this.sheet.querySelector(".np-bg")!).backgroundColor);
		const mix = (i: number) => { const n = (h: string) => parseInt(h.slice(i, i + 2), 16); return Math.round(n(c.hex) + (n(back.hex) - n(c.hex)) * c.clear / 100).toString(16).padStart(2, "0"); };
		return (mix(0) + mix(2) + mix(4)).toUpperCase();
	}

	private names = new Set<string>();
	/** PowerPoint's Morph pairs objects on two slides that have the same name with !! in front. */
	private name(e: Element): { objectName?: string } {
		const picture = this.pictures.get(e);
		if (picture) return { objectName: picture };
		// The only formula or code on a slide most likely became the one on the next, even if it reads differently.
		const kind = e.closest("pre") ? "code" : e.closest(".math-block, mjx-container[display=true]") ? "formula" : e.matches("svg") ? "diagram" : "";
		// The texts next to a character change, but they stay in their place.
		const col = e.parentElement?.matches(".is-spotlight > .np-col") ? e.parentElement : null, spot = col && `text ${Array.from(col.parentElement!.children).indexOf(col) + 1}.${Array.from(col.children).indexOf(e) + 1}`;
		const key = spot || e.closest<HTMLElement>("[data-np-id]")?.dataset.npId || kind || (e.getAttribute("alt") || e.textContent || "").replace(/\s+/g, " ").trim().slice(0, 60);
		if (!key || this.names.has(key)) return {};
		this.names.add(key);
		return { objectName: `!!${key.replace(/[<>&"']/g, "")}` };
	}

	async build() {
		const bg = this.sheet.querySelector<HTMLElement>(".np-bg")!, cs = this.css(bg);
		const plain = cs.backgroundImage === "none" && !bg.children.length && ["::before", "::after"].every((q) => /^(none|normal)$/.test(this.css(bg, q).content));
		if (plain) this.slide.background = { color: color(cs.backgroundColor).hex };
		else this.slide.addImage({ data: await this.draw(this.sheet, [bg]), x: 0, y: 0, w: this.p.w * IN, h: this.p.h * IN, ...(bg.querySelector(":scope > img") ? this.name(bg.querySelector(":scope > img")!) : {}) });
		for (const e of Array.from(this.sheet.querySelectorAll<HTMLElement>(".np-fig, .np-content, .np-footer, .np-number"))) { if (e.matches(".np-fig")) await this.figure(e); else await this.add(e); }
	}

	/** A picture or shape with a place of its own. Its name lets PowerPoint move it to where it is on the next slide. */
	private async figure(e: HTMLElement) {
		const cs = this.css(e), box = { x: e.offsetLeft, y: e.offsetTop, w: e.offsetWidth, h: e.offsetHeight }, seen = parseFloat(cs.opacity);
		if (!seen || box.w < 1 || box.h < 1) return;
		const key = this.pictures.get(e) || `!!${(e.dataset.npId || e.dataset.fig || "shape").replace(/[<>&"']/g, "")}`, objectName = this.names.has(key) ? undefined : key;
		this.names.add(key);
		const rotate = ((parseFloat(cs.rotate) || 0) % 360 + 360) % 360, radius = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, Math.min(box.w, box.h) / 2);
		const imgs = Array.from(e.querySelectorAll<HTMLImageElement>("img")), img = imgs.reverse().find((i) => +this.css(i).opacity > 0);
		if (!img) {
			if (!e.matches(".is-img") && cs.backgroundImage === "none") {
				const fill = color(cs.backgroundColor);
				this.slide.addShape(e.matches(".is-circle") ? "ellipse" : radius ? "roundRect" : "rect", { ...at(box), rotate, objectName, fill: { color: fill.hex, transparency: Math.round(100 - (100 - fill.clear) * seen) }, ...(radius && !e.matches(".is-circle") ? { rectRadius: radius * IN } : {}) });
			} else await this.image(e);
			return;
		}
		if (img.dataset.npMedia && addMedia(this.slide, this.sheet, e.firstElementChild as HTMLElement, this.media, this.warn, true)) return;
		// Drawn again at the size that it has here, because PowerPoint can't read every kind of picture.
		const nw = img.naturalWidth || 600, nh = img.naturalHeight || 600, cover = this.css(img).objectFit === "cover", k = Math.min(this.scale, Math.max(1, nw / box.w)) ;
		const c = createEl("canvas", { attr: { width: Math.max(1, Math.round(box.w * k)), height: Math.max(1, Math.round(box.h * k)) } }), x = c.getContext("2d")!;
		if (e.matches(".is-flipped")) { x.translate(c.width, 0); x.scale(-1, 1); }
		if (radius) { x.beginPath(); x.roundRect(0, 0, c.width, c.height, radius * k); x.clip(); }
		const f = cover ? Math.max(c.width / nw, c.height / nh) : 0, w = cover ? nw * f : c.width, h = cover ? nh * f : c.height;
		x.drawImage(img, (c.width - w) / 2, (c.height - h) / 2, w, h);
		const data = `data:image/png;base64,${bufToBase64(await canvasBytes(c, "image/png"))}`;
		freeCanvas(c);
		this.slide.addImage({ data, ...at(box), rotate, objectName, transparency: Math.round((1 - seen) * 100), altText: (e.dataset.fig || "").replace(/^np-cast /, "") || undefined, ...(cs.filter.includes("drop-shadow") ? { shadow: { type: "outer", color: "000000", opacity: 0.45, blur: 8, offset: 5, angle: 90 } } : {}) });
	}

	private async add(e: HTMLElement): Promise<void> {
		const cs = this.css(e), box = boxOf(this.sheet, e);
		if (cs.display === "none" || cs.visibility === "hidden") return;
		if (cs.display === "contents") { for (const k of Array.from(e.children) as HTMLElement[]) await this.add(k); return; }
		if (box.w < 1 || box.h < 1) return;
		if (e.dataset.npMedia && addMedia(this.slide, this.sheet, e, this.media, this.warn)) return;
		if (e.matches("ul, ol") && this.simpleList(e)) { this.list(e, box); return; }
		if (e.matches("table") && !e.querySelector(PICTURES)) { this.table(e as HTMLTableElement, box); return; }
		if (e.matches("hr")) { this.slide.addShape("rect", { ...at({ ...box, h: Math.max(1, box.h) }), fill: { color: color(cs.borderTopColor).hex } }); return; }
		if (e.matches(PICTURES)) { await this.image(e); return; }
		const kids = Array.from(e.children) as HTMLElement[];
		const inline = kids.every((k) => k.matches(INLINE) && !k.querySelector(`:not(${INLINE})`));
		const hasText = Array.from(e.childNodes).some((n) => n.nodeType === 3 && n.nodeValue?.trim());
		if (inline && e.textContent?.trim()) { this.frame(e, box); this.text(e, box); return; }
		// Words mixed with equations or icons only line up as a picture.
		if (hasText) { await this.image(e); return; }
		this.frame(e, box);
		for (const k of kids) await this.add(k);
	}

	private async image(e: HTMLElement) {
		const b = boxOf(this.sheet, e.matches(".math, mjx-container") ? e.querySelector("mjx-math") || e : e), pad = 3;
		const x = Math.max(0, Math.floor(b.x - pad)), y = Math.max(0, Math.floor(b.y - pad));
		const box = { x, y, w: Math.min(this.p.w - x, Math.ceil(b.w + pad * 2)), h: Math.min(this.p.h - y, Math.ceil(b.h + pad * 2)) };
		if (box.w > 0 && box.h > 0) this.slide.addImage({ data: await this.draw(this.sheet, [e], box), ...at(box), ...this.name(e), altText: e.getAttribute("alt") || e.textContent?.trim().slice(0, 200) || undefined });
	}

	/** The background and the side line of callouts, quotes and code. */
	private frame(e: HTMLElement, box: Box) {
		const cs = this.css(e), fill = color(cs.backgroundColor), w = parseFloat(cs.borderLeftWidth) || 0;
		const radius = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, box.h / 2);
		const stat = e.closest(".np-stat"), name = stat ? { objectName: `!!bar ${Array.from(this.sheet.querySelectorAll(".np-stat")).indexOf(stat)}${stat === e ? "" : " fill"}` } : {};
		if (stat === e) { this.slide.addShape("rect", { ...at(box), ...name, line: { color: color(cs.borderTopColor).hex, width: w * PT } }); return; }
		if (fill.clear < 100 && box.w >= 1) this.slide.addShape(radius ? "roundRect" : "rect", { ...at(box), ...name, fill: { color: fill.hex, transparency: fill.clear }, ...(radius ? { rectRadius: radius * IN } : {}) });
		if (w >= 1 && cs.borderLeftStyle !== "none" && !parseFloat(cs.borderRightWidth)) this.slide.addShape("rect", { ...at({ ...box, w }), fill: { color: color(cs.borderLeftColor).hex } });
	}

	private style(e: Element): Opts {
		const cs = this.css(e), c = color(cs.color), a = e.closest("a");
		const line = (q: string) => { for (let x: Element | null = e; x && x !== this.sheet; x = x.parentElement) { if (this.css(x).textDecorationLine.includes(q)) return true; if (!x.matches(INLINE)) break; } return false; };
		const o: Opts = { color: c.hex, fontSize: Math.round(parseFloat(cs.fontSize) * PT * 10) / 10, fontFace: fontFace(cs.fontFamily), bold: +cs.fontWeight >= 600, italic: cs.fontStyle === "italic" };
		if (c.clear) o.transparency = c.clear;
		if (line("line-through")) o.strike = true;
		if (line("underline")) o.underline = { style: "sng" };
		if (e.closest("sup")) o.superscript = true;
		if (e.closest("sub")) o.subscript = true;
		const mark = e.closest("mark, code:not(pre code)");
		if (mark) { const h = this.css(mark).backgroundColor; if (color(h).clear < 60) o.highlight = this.solid(h); }
		const url = a?.getAttribute("href") || "";
		if (/^(https?|mailto):/i.test(url)) o.hyperlink = { url };
		return o;
	}

	/** Text that floats to the right, like the answers of Napkin Math. It gets a box of its own. */
	private floats = (e: Element) => this.css(e).float === "right" && !!e.textContent?.trim();

	/** Adds those boxes, and returns the space that they leave for the other text, with the gap in between. */
	private beside(e: HTMLElement, b: Box): { b: Box; gap: number } {
		const all = Array.from(e.querySelectorAll<HTMLElement>("*")).filter(this.floats), list = all.filter((f) => !all.some((o) => o !== f && o.contains(f)));
		if (!list.length) return { b, gap: Infinity };
		let side = Infinity, gap = Infinity, end = 0;
		for (const f of list) {
			const box = boxOf(this.sheet, f), margin = parseFloat(this.css(f).marginLeft) || 0;
			if (box.w < 1 || box.h < 1) continue;
			this.frame(f, box);
			this.text(f, box, margin);
			side = Math.min(side, box.x - margin);
			gap = Math.min(gap, margin);
		}
		// Other lines can be longer than the one with the widest answer.
		const r = this.p.doc.createRange(), walk = this.p.doc.createTreeWalker(e, 4);
		while (walk.nextNode()) {
			if (list.some((f) => f.contains(walk.currentNode))) continue;
			r.selectNodeContents(walk.currentNode);
			const t = boxOf(this.sheet, r);
			if (t.w) end = Math.max(end, t.x + t.w);
		}
		return { b: { ...b, w: Math.min(b.w, Math.max(side, end) - b.x) }, gap };
	}

	/** The text of an element, cut where the formatting changes. */
	private runs(e: Element, skip = ""): Run[] {
		const out: Run[] = [], pre = this.css(e).whiteSpace.startsWith("pre");
		let soft = false;
		const walk = (n: Node) => {
			if (n.nodeType === 3) {
				let s = n.nodeValue || "";
				const upper = this.css(n.parentElement!).textTransform === "uppercase";
				if (upper) s = s.toUpperCase();
				const lines = pre ? s.replace(/\n$/, "").split("\n") : [s.replace(/\s+/g, " ")];
				lines.forEach((t, i) => {
					if (i) soft = true;
					if (!pre && (!out.length || soft || / $/.test(out[out.length - 1].text || ""))) t = t.replace(/^ /, "");
					if (!t && !pre) return;
					out.push({ text: t, options: { ...this.style(n.parentElement!), ...(soft && out.length ? { softBreakBefore: true } : {}) } });
					soft = false;
				});
			} else if (n instanceof Element || n.nodeType === 1) {
				const x = n as HTMLElement;
				if ((skip && x.matches(skip)) || this.floats(x)) return;
				if (x.matches("br")) { soft = true; const o = out[out.length - 1]; if (o && !pre) o.text = (o.text || "").replace(/ $/, ""); }
				else if (x.matches("input[type=checkbox]")) out.push({ text: x.hasAttribute("checked") ? "☑ " : "☐ ", options: this.style(x.parentElement!) });
				else x.childNodes.forEach(walk);
			}
		};
		e.childNodes.forEach(walk);
		const last = out[out.length - 1];
		if (last && !pre) last.text = (last.text || "").replace(/ $/, "");
		return out.filter((r) => r.text || pre);
	}

	private lineHeight(e: Element): number {
		const cs = this.css(e);
		return Math.round((parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3) * PT * 10) / 10;
	}

	private align(e: Element): "left" | "center" | "right" {
		const cs = this.css(e), a = cs.textAlign;
		return a === "center" ? "center" : a === "right" || a === "end" || (a === "start" && cs.direction === "rtl") ? "right" : "left";
	}

	private inner(e: Element, b: Box): Box {
		const cs = this.css(e), n = (v: string) => parseFloat(v) || 0;
		const l = n(cs.paddingLeft) + n(cs.borderLeftWidth), t = n(cs.paddingTop) + n(cs.borderTopWidth);
		return { x: b.x + l, y: b.y + t, w: b.w - l - n(cs.paddingRight) - n(cs.borderRightWidth), h: b.h - t - n(cs.paddingBottom) - n(cs.borderBottomWidth) };
	}

	private text(e: HTMLElement, box: Box, room = 0) {
		const runs = this.runs(e), { b, gap } = this.beside(e, this.inner(e, box)), align = this.align(e);
		if (!runs.length) return;
		// Fonts differ a little between computers. Extra width keeps a full line from wrapping.
		const slack = Math.min(Math.max(b.w * 0.06, room), gap, this.p.w - b.x - b.w);
		const shift = align === "center" ? slack / 2 : align === "right" ? slack : 0;
		this.slide.addText(runs, { ...at({ ...b, x: b.x - shift }, slack), ...this.name(e), margin: 0, align, valign: "top", lineSpacing: this.lineHeight(e), fit: "shrink", rtlMode: this.css(e).direction === "rtl" });
	}

	private simpleList = (e: HTMLElement) => !e.querySelector(PICTURES + ", pre, table, blockquote, .callout, video, .np-stat") && e.offsetHeight > 0;

	private list(e: HTMLElement, box: Box) {
		const runs: Run[] = [];
		let last = box.y;
		const walk = (list: Element, level: number) => {
			let n = (list as HTMLOListElement).start || 1;
			for (const li of Array.from(list.children)) {
				if (!li.matches("li")) continue;
				const own = this.runs(li, "ul, ol, .list-bullet, .list-collapse-indicator"), size = parseFloat(this.css(li).fontSize) * PT;
				if (own.length) {
					const task = li.matches(".task-list-item"), indent = Math.round(size * 1.3), r = this.p.doc.createRange();
					r.selectNodeContents(li);
					const top = boxOf(this.sheet, r).y, gap = Math.max(0, (parseFloat(this.css(li).paddingTop) + parseFloat(this.css(li).marginTop)) * PT);
					own.forEach((x) => { Object.assign(x.options!, { indentLevel: level, lineSpacing: this.lineHeight(li), ...(runs.length ? { paraSpaceBefore: gap } : {}) }); });
					last = top;
					if (!task) own[0].options!.bullet = list.matches("ol") ? { type: "number", numberStartAt: n, indent } : { indent };
					own[own.length - 1].options!.breakLine = true;
					runs.push(...own);
				}
				n++;
				li.querySelectorAll(":scope > ul, :scope > ol").forEach((x) => walk(x, level + 1));
			}
		};
		walk(e, 0);
		void last;
		const { b, gap } = this.beside(e, box);
		if (!runs.length) return;
		this.slide.addText(runs, { ...at(b, Math.min(b.w * 0.04, gap, this.p.w - b.x - b.w)), ...this.name(e), margin: 0, valign: "top", align: this.align(e), fit: "shrink" });
	}

	private table(e: HTMLTableElement, box: Box) {
		const rows = Array.from(e.rows);
		if (!rows.length) return;
		const cells: PptxGenJS.TableRow[] = rows.map((r) => Array.from(r.cells).map((c) => {
			const cs = this.css(c), bg = [c, r, r.parentElement!].map((x) => color(this.css(x).backgroundColor)).find((x) => x.clear < 50);
			const side = (s: "Top" | "Right" | "Bottom" | "Left") => { const w = parseFloat(cs.getPropertyValue(`border-${s.toLowerCase()}-width`)) || 0; return w ? { type: "solid" as const, pt: w * PT, color: this.solid(cs.getPropertyValue(`border-${s.toLowerCase()}-color`)) } : { type: "none" as const }; };
			const pad = (s: string) => (parseFloat(cs.getPropertyValue(`padding-${s}`)) || 0) * IN;
			const base = this.style(c);
			return { text: this.runs(c) as PptxGenJS.TableCell[], options: { color: base.color, fontSize: base.fontSize, fontFace: base.fontFace, align: this.align(c), valign: "middle", margin: [pad("top"), pad("right"), pad("bottom"), pad("left")], border: [side("Top"), side("Right"), side("Bottom"), side("Left")], ...(bg ? { fill: { color: bg.hex } } : {}), ...(c.colSpan > 1 ? { colspan: c.colSpan } : {}), ...(c.rowSpan > 1 ? { rowspan: c.rowSpan } : {}) } };
		}));
		const widths = Array.from(rows[0].cells).flatMap((c) => Array.from({ length: c.colSpan }, () => (c.getBoundingClientRect().width / c.colSpan) * IN));
		this.slide.addTable(cells, { x: box.x * IN, y: box.y * IN, w: box.w * IN, colW: widths, rowH: rows.map((r) => r.getBoundingClientRect().height * IN) });
		this.beside(e, box);
	}
}
