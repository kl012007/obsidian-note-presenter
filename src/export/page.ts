import { bufToBase64, mimeFor, nextFrame, sleep, withTimeout } from "../util";

/** Undoes the app layout rules that would clip or offset the slides, and stops anything that moves. */
const BASE_CSS = `
html, body { height: auto !important; min-height: 0 !important; width: auto !important; overflow: visible !important; position: static !important; margin: 0 !important; padding: 0 !important; transform: none !important; contain: none !important; }
html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
.np-doc, .np-doc *, .np-doc *::before, .np-doc *::after { animation: none !important; transition: none !important; content-visibility: visible !important; }
.np-picking * { visibility: hidden !important; }
.np-picking [data-np-pick], .np-picking [data-np-pick] * { visibility: visible !important; }
`;

const STATE = /:(hover|active|focus|focus-visible|focus-within|target|visited|fullscreen)\b/;
const PSEUDO = /::?(before|after|first-line|first-letter|marker|placeholder|selection|backdrop|-webkit-[\w-]+|-moz-[\w-]+)(\([^)]*\))?/g;

function splitTop(sel: string): string[] {
	const out: string[] = [];
	let depth = 0, cur = "", quote = "";
	for (const ch of sel) {
		if (quote) { if (ch === quote) quote = ""; }
		else if (ch === '"' || ch === "'") quote = ch;
		else if (ch === "(" || ch === "[") depth++;
		else if (ch === ")" || ch === "]") depth--;
		else if (ch === "," && !depth) { out.push(cur.trim()); cur = ""; continue; }
		cur += ch;
	}
	if (cur.trim()) out.push(cur.trim());
	return out;
}

interface Face { family: string; css: string; base: string; weight: string; style: string }

/** Copies the app, theme and plugin CSS, keeping only rules that match something in the exported note. */
async function collectCss(doc: Document): Promise<string> {
	const faces: Face[] = [];
	const seen = new Map<string, boolean>();
	const matches = (part: string): boolean => {
		let v = seen.get(part);
		if (v !== undefined) return v;
		if (STATE.test(part.replace(/:not\([^)]*\)/g, ""))) v = false;
		else {
			const plain = part.replace(PSEUDO, "").trim();
			const q = !plain ? "*" : /[\s>+~]$/.test(plain) ? plain + "*" : plain;
			try { v = !!doc.querySelector(q); } catch { v = true; }
		}
		seen.set(part, v);
		return v;
	};
	const walk = (rules: ArrayLike<CSSRule>, base: string): string => {
		let out = "";
		for (const r of Array.from(rules)) {
			const kind = r.constructor.name;
			const any = r as any;
			if (typeof any.selectorText === "string" && any.style && kind !== "CSSPageRule") {
				const keep = splitTop(any.selectorText).filter(matches);
				if (!keep.length) continue;
				const css: string = r.cssText;
				const brace = css.indexOf("{", 0);
				out += (css.startsWith(any.selectorText) ? keep.join(", ") + " " + css.slice(any.selectorText.length).trim() : css.slice(0, brace) + css.slice(brace)) + "\n";
			} else if (r.type === 5) {
				faces.push({
					family: any.style.getPropertyValue("font-family").replace(/["']/g, "").trim().toLowerCase(), css: r.cssText, base,
					weight: any.style.getPropertyValue("font-weight") || "400", style: any.style.getPropertyValue("font-style") || "normal",
				});
			} else if (r.type === 4) {
				if (window.matchMedia(any.media.mediaText).matches) out += walk(any.cssRules, base);
			} else if (r.type === 3) {
				try { if (any.styleSheet && (!any.media.mediaText || window.matchMedia(any.media.mediaText).matches)) out += walk(any.styleSheet.cssRules, any.styleSheet.href || base); } catch { /* cross-origin */ }
			} else if (r.type === 7) continue;
			else if (any.cssRules && /^@(supports|layer|container)/.test(r.cssText)) {
				const inner = walk(any.cssRules, base);
				if (inner) out += r.cssText.slice(0, r.cssText.indexOf("{")) + "{\n" + inner + "}\n";
			} else if (/^@(property|layer|counter-style)/.test(r.cssText)) out += r.cssText + "\n";
		}
		return out;
	};
	let css = "", since = performance.now();
	const sheets = [...Array.from(document.styleSheets), ...((document as any).adoptedStyleSheets || [])] as CSSStyleSheet[];
	for (const sh of sheets) {
		if (sh.disabled) continue;
		try {
			// The app has thousands of rules. In small portions, a pointer or video on the slide keeps moving.
			const rules = Array.from(sh.cssRules);
			for (let i = 0; i < rules.length; i += 250) {
				if (performance.now() - since > 8) { await sleep(0); since = performance.now(); }
				css += walk(rules.slice(i, i + 250), sh.href || document.baseURI);
			}
		} catch { /* cross-origin sheet */ }
	}
	return (await fontCss(faces, css, doc)) + css;
}

const normWeight = (w: string) => (w === "normal" ? "400" : w === "bold" ? "700" : w);

async function fontCss(faces: Face[], css: string, doc: Document): Promise<string> {
	// A font the note uses has already been loaded by the app, because the note was just on screen.
	const loaded = new Set<string>();
	document.fonts?.forEach((f) => { if (f.status === "loaded") loaded.add(`${f.family.replace(/["']/g, "").toLowerCase()}|${normWeight(f.weight)}|${f.style}`); });
	const text = (css + doc.body.innerHTML.replace(/data:[^"')]+/g, "")).toLowerCase();
	let out = "";
	const done = new Set<string>();
	for (const f of faces) {
		if (!text.includes(f.family) || done.has(f.css)) continue;
		if (loaded.size && !loaded.has(`${f.family}|${normWeight(f.weight)}|${f.style}`)) continue;
		done.add(f.css);
		out += (await inlineUrls(f.css, f.base)) + "\n";
	}
	return out;
}

/** Fonts that were read before. The remote gets a picture of every slide, and they are the same each time. */
const files = new Map<string, string>();

async function inlineUrls(css: string, base: string): Promise<string> {
	const re = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"']*))\s*\)/g;
	const jobs = new Map<string, string>();
	let m: RegExpExecArray | null;
	while ((m = re.exec(css))) {
		const u = (m[1] ?? m[2] ?? m[3] ?? "").trim();
		if (!u || u.startsWith("data:") || u.startsWith("#") || jobs.has(u)) continue;
		try {
			const abs = new URL(u, base).href, known = files.get(abs);
			if (known) { jobs.set(u, known); continue; }
			const r = await withTimeout(fetch(abs), 8000, "Font");
			if (!r.ok) throw new Error();
			const b = await r.blob();
			const data = `data:${mimeFor(abs) || b.type || "application/octet-stream"};base64,${bufToBase64(await b.arrayBuffer())}`;
			jobs.set(u, data);
			if (/\.(woff2?|ttf|otf)\b/i.test(abs)) files.set(abs, data);
		} catch { jobs.set(u, "data:,"); }
	}
	return css.replace(re, (all, a, b, c) => {
		const v = jobs.get((a ?? b ?? c ?? "").trim());
		return v ? `url("${v}")` : all;
	});
}

export interface PageDoc {
	doc: Document;
	win: Window;
	root: HTMLElement;
	/** One element for each slide, stacked from top to bottom. */
	sheets: HTMLElement[];
	css: string;
	w: number;
	h: number;
	destroy(): void;
}

/** Lays the finished slides out in an isolated frame, with only the CSS that they use. */
export async function buildPageDoc(root: HTMLElement, w: number, h: number, bodyClass: string, bodyStyle: string): Promise<PageDoc> {
	const frame = document.body.createEl("iframe", { cls: "np-frame" });
	frame.style.width = w + "px";
	frame.style.height = h * root.children.length + "px";
	const doc = frame.contentDocument!, win = frame.contentWindow!;
	doc.open();
	doc.write("<!DOCTYPE html><html><head><meta charset='utf-8'></head><body></body></html>");
	doc.close();
	doc.body.className = bodyClass;
	doc.body.setAttribute("style", bodyStyle);
	const copy = doc.importNode(root, true);
	doc.body.appendChild(copy);
	const css = (await inlineUrls(await collectCss(doc), document.baseURI)) + BASE_CSS;
	const st = doc.createElement("style");
	st.textContent = css;
	doc.head.appendChild(st);
	await nextFrame();
	await withTimeout(Promise.all(Array.from(doc.images).map((i) => i.decode().catch(() => {}))), 15000, "Images").catch(() => {});
	// Touch layout first, so that the frame starts loading its fonts before we wait for them.
	void copy.offsetHeight;
	if (doc.fonts) await withTimeout(doc.fonts.ready, 8000, "Fonts").catch(() => {});
	await nextFrame();
	return { doc, win, root: copy, sheets: Array.from(copy.children) as HTMLElement[], css, w, h, destroy: () => frame.remove() };
}

/** The classes of the app that say something about its look, and not about the device or the window. */
export const bodyClass = () => document.body.className.split(/\s+/).filter((c) => !/^(is-(mobile|phone|tablet|ios|android|focused|fullscreen|hidden-frameless|frameless|maximized|translucent)|mod-(macos|windows|linux)|show-.*|emulate-mobile)$/.test(c)).join(" ");

/** What is still being drawn, as a short label, or "" when nothing is known to be pending. */
export function pending(host: HTMLElement): string {
	// TikZJax shows an animated SVG while it compiles.
	if (host.querySelector('script[type="text/tikz"], .block-language-tikz svg animate')) return "TikZ diagrams";
	for (const m of Array.from(host.querySelectorAll(".mermaid"))) if (!m.querySelector("svg") && !m.querySelector(".mermaid-error")) return "Mermaid diagrams";
	for (const i of Array.from(host.querySelectorAll("img"))) if (i.getAttribute("src") && !i.complete) return "images";
	for (const e of Array.from(host.querySelectorAll<HTMLElement>(".is-loading, .loading-indicator"))) if (e.offsetParent) return "embedded content";
	return "";
}
