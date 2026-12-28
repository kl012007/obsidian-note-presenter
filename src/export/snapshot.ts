import { App, TFile, requestUrl } from "obsidian";
import { tintRange } from "../figures";
import { vimeoId, youtubeId } from "../slide";
import { Progress, bufToBase64, mimeFor, nextId, withTimeout } from "../util";
import { Take } from "./manim";

/** A video or player, which is a still picture in the drawn slide and can be put back by formats that play video. */
export interface Media {
	poster: string;
	/** The file itself, when it is in the vault or was made from a Manim scene. */
	data?: ArrayBuffer;
	mime?: string;
	/** Where to watch it, for videos on the web. */
	url?: string;
	youtube?: string;
	vimeo?: string;
	loop?: boolean;
	/** A video behind the slide. */
	background?: boolean;
}

const REMOVE = [
	"script", "noscript", "link[rel=stylesheet]", ".copy-code-button", ".edit-block-button", ".code-block-flair", ".heading-collapse-indicator",
	".collapse-indicator", ".list-collapse-indicator", ".markdown-embed-link", ".callout-fold", ".mod-frontmatter", ".metadata-container", "mjx-assistive-mml",
].join(",");

const decode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

export class Snapshots {
	readonly media = new Map<string, Media>();
	private files = new Map<string, TFile>();
	private cache = new Map<string, Promise<string>>();
	private posters = new Map<string, HTMLElement>();

	/** `quick` is for small pictures during a presentation: videos and scenes are shown as they are at that moment. */
	constructor(private app: App, private file: TFile, private takes: Map<Element, Take | null>, private warn: (s: string) => void, private progress: Progress, private quick = false) {
		for (const f of app.vault.getFiles()) if (mimeFor(f.path)) this.files.set(app.vault.getResourcePath(f).split("?")[0], f);
	}

	/** A copy of a slide that needs nothing from the app: files are inside it, and moving parts are pictures. */
	async take(live: HTMLElement): Promise<HTMLElement> {
		const copy = live.cloneNode(true) as HTMLElement;
		const all = (q: string) => { const a = Array.from(live.querySelectorAll<HTMLElement>(q)), b = Array.from(copy.querySelectorAll<HTMLElement>(q)); return a.map((e, i) => [e, b[i]] as const); };

		// Pair everything up before the first replacement, or the two lists no longer match.
		const scenes = all(".manim-live"), canvases = all("canvas"), inputs = all("input"), players = all("video, iframe, webview, audio");
		for (const [from, to] of scenes) {
			const t = this.quick ? sceneNow(from) : this.takes.get(from), stage = to.querySelector<HTMLElement>(".manim-live-stage");
			to.querySelectorAll(".manim-live-bar, .manim-live-error").forEach((e) => e.remove());
			if (!t || !stage) { to.replaceWith(note("Manim scene")); continue; }
			const picture = t.picture.toDataURL("image/png");
			// With the controls gone, the scene can use their space too.
			const width = from.offsetWidth, height = Math.round(width * t.picture.height / t.picture.width);
			to.replaceWith(t.video ? this.shot({ poster: picture, data: t.video, mime: "video/mp4" }, width, height) : still(picture, width, height));
		}
		// Cloning loses what is drawn on a canvas and what is typed in a form.
		for (const [from, to] of canvases) {
			if (!copy.contains(to)) continue;
			try { to.replaceWith(still((from as HTMLCanvasElement).toDataURL("image/png"), from.offsetWidth, from.offsetHeight)); }
			catch { this.warn("A canvas drawing could not be read."); to.remove(); }
		}
		for (const [from, to] of inputs) {
			const a = from as HTMLInputElement;
			if (a.type === "checkbox" || a.type === "radio") to.toggleAttribute("checked", a.checked); else to.setAttribute("value", a.value);
		}
		for (const [from, to] of players) {
			if (!copy.contains(to)) continue;
			this.progress.check();
			if (from.matches("audio")) { to.replaceWith(note("Audio")); this.warn("Audio can't be exported, so a placeholder was used."); continue; }
			const background = !!from.closest(".np-bg, .np-fig");
			to.replaceWith(await this.video(from, background));
		}

		let stuck = 0;
		copy.querySelectorAll('.block-language-tikz svg animate, script[type="text/tikz"]').forEach((a) => { (a.closest("svg") || a).replaceWith(note("This TikZ diagram was not drawn. Check it for errors.")); stuck++; });
		if (stuck) this.warn(`${stuck} TikZ diagram${stuck > 1 ? "s were" : " was"} not drawn. Check for errors in the diagram. If other diagrams are stuck too, restart Obsidian, because one broken diagram can block TikZJax.`);
		copy.querySelectorAll(REMOVE).forEach((e) => e.remove());
		copy.querySelectorAll("details").forEach((d) => d.setAttribute("open", ""));
		copy.querySelectorAll("object, embed").forEach((e) => e.replaceWith(note("Embedded file")));
		// Event handlers from raw HTML must not travel with an exported file.
		copy.querySelectorAll("*").forEach((e) => {
			for (const a of Array.from(e.attributes)) if (/^on/i.test(a.name) || (/^(href|src|xlink:href)$/i.test(a.name) && /^\s*javascript:/i.test(a.value))) e.removeAttribute(a.name);
		});

		for (const img of Array.from(copy.querySelectorAll<HTMLImageElement>("img"))) {
			this.progress.check();
			const src = img.getAttribute("src") || "";
			img.removeAttribute("srcset");
			img.removeAttribute("loading");
			if (!src || src.startsWith("data:")) continue;
			try {
				if (src.includes("invalid.site")) throw new Error("TikZ");
				img.setAttribute("src", await this.load(src));
			} catch {
				const text = src.includes("invalid.site") ? "This TikZ diagram has an error." : `Image not available: ${img.getAttribute("alt") || decode(src.split(/[?#]/)[0].split("/").pop() || "image")}`;
				img.replaceWith(note(text));
				this.warn(text);
			}
		}
		for (const img of Array.from(copy.querySelectorAll<HTMLImageElement>(".np-tint"))) {
			// An SVG filter does not work in every viewer, so the colour becomes part of the picture.
			img.style.removeProperty("filter");
			const src = img.getAttribute("src")!, key = `${img.dataset.npTint} ${src}`;
			let p = this.cache.get(key);
			if (!p) this.cache.set(key, (p = tinted(src, img.dataset.npTint!.split(",").map(Number))));
			try { img.setAttribute("src", await p); } catch { img.remove(); }
		}
		copy.querySelectorAll(".np-defs").forEach((e) => e.remove());
		for (const im of Array.from(copy.querySelectorAll("svg image"))) {
			const attr = im.hasAttribute("href") ? "href" : "xlink:href", src = im.getAttribute(attr) || "";
			if (!src || src.startsWith("data:")) continue;
			try { im.setAttribute(attr, await this.load(src)); } catch { im.remove(); this.warn("An image inside an SVG could not be loaded."); }
		}
		return copy;
	}

	/** The still for a video. The rest is found again through its number. */
	private shot(m: Media, w: number, h: number): HTMLElement {
		const id = nextId(), img = still(m.poster, w, h);
		this.media.set(id, m);
		img.dataset.npMedia = id;
		return img;
	}

	private async video(el: HTMLElement, background: boolean): Promise<HTMLElement> {
		const src = el.getAttribute("src") || el.querySelector("source")?.getAttribute("src") || "";
		const w = el.offsetWidth || 1280, h = el.offsetHeight || 720;
		const youtube = youtubeId(src), vimeo = vimeoId(src);
		if (youtube || vimeo) {
			const url = youtube ? `https://www.youtube.com/watch?v=${youtube}` : `https://vimeo.com/${vimeo}`;
			const thumb = youtube ? await this.load(`https://i.ytimg.com/vi/${youtube}/hqdefault.jpg`).then(picture).catch(() => null) : null;
			return this.shot({ poster: poster(thumb, w, h, thumb ? "" : url), url, youtube, vimeo }, w, h);
		}
		const file = this.files.get(src.split(/[?#]/)[0]);
		if (this.quick && el instanceof HTMLVideoElement) {
			const now = frameNow(el);
			if (now) { const img = still(now, background ? 0 : w, background ? 0 : h); if (!background) img.style.setProperty("object-fit", "contain"); return img; }
			const known = this.posters.get(src);
			if (known) return known.cloneNode() as HTMLElement;
			// Reading a whole film takes too long and too much memory.
			if (!file || file.stat.size > 40e6) return still(poster(null, w, h, file?.name || src), background ? 0 : w, background ? 0 : h);
		}
		if (!(el instanceof HTMLVideoElement) || (!file && !/^https?:/i.test(src))) {
			if (/^https?:/i.test(src)) return this.shot({ poster: poster(null, w, h, src), url: src }, w, h);
			this.warn("Something embedded in a slide can't be exported, so a placeholder was used.");
			return note("Embedded content");
		}
		const loop = el.loop, data = file && await this.app.vault.readBinary(file), mime = mimeFor(file?.path || src) || "video/mp4";
		// Read from a copy in memory, because drawing a frame of the original can be forbidden.
		const frame = data ? await firstFrame(data, mime, +(/#t=([\d.]+)/.exec(src)?.[1] || 0)).catch(() => null) : null;
		if (this.quick) {
			const img = still(poster(frame, w, h, frame ? "" : file?.name || src), background ? 0 : w, background ? 0 : h);
			this.posters.set(src, img);
			return img.cloneNode() as HTMLElement;
		}
		if (data && !frame) this.warn(`No picture could be made of ${file!.name}.`);
		const m: Media = { poster: background ? (frame ? frame.toDataURL("image/jpeg", 0.9) : "") : poster(frame, w, h, frame ? "" : file?.name || src), data, mime, loop, background, url: data ? undefined : src };
		return this.shot(m, background ? 0 : w, background ? 0 : h);
	}

	private load(src: string): Promise<string> {
		let p = this.cache.get(src);
		if (!p) this.cache.set(src, (p = this.inline(src)));
		return p;
	}

	private async inline(src: string): Promise<string> {
		let buf: ArrayBuffer, type = mimeFor(src);
		const local = this.files.get(src.split("?")[0]) || (/^[a-z][a-z0-9+.-]*:/i.test(src) ? null : this.app.metadataCache.getFirstLinkpathDest(decode(src), this.file.path));
		if (local) { buf = await this.app.vault.readBinary(local); type = mimeFor(local.path); }
		else if (/^https?:/i.test(src) && !/^https?:\/\/(localhost|127\.0\.0\.1)([:/]|$)/i.test(src)) {
			const r = await withTimeout(requestUrl({ url: src }), 20000, "Image download");
			buf = r.arrayBuffer;
			type = (r.headers["content-type"] || r.headers["Content-Type"] || type).split(";")[0].trim();
		} else {
			const r = await fetch(src);
			if (!r.ok) throw new Error("HTTP " + r.status);
			const b = await r.blob();
			buf = await b.arrayBuffer();
			type = b.type || type;
		}
		if (!type.startsWith("image/")) {
			if (/^\s*(<\?xml|<svg)/.test(new TextDecoder().decode(buf.slice(0, 200)))) type = "image/svg+xml";
			else throw new Error("Not an image");
		}
		const url = `data:${type};base64,${bufToBase64(buf)}`;
		return type === "image/svg+xml" ? url : shrink(url, buf.byteLength, this.quick ? 800 : 2560);
	}
}

/** What a video shows right now, or nothing if the browser doesn't let us read it. */
function frameNow(v: HTMLVideoElement): string | null {
	if (v.readyState < 2 || !v.videoWidth) return null;
	const k = Math.min(1, 640 / v.videoWidth), c = createEl("canvas", { attr: { width: Math.max(1, Math.round(v.videoWidth * k)), height: Math.max(1, Math.round(v.videoHeight * k)) } });
	try { c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", 0.8); } catch { return null; } finally { c.width = c.height = 0; }
}

function sceneNow(el: HTMLElement): Take | null {
	const stage = el.querySelector<HTMLElement>(".manim-live-stage"), from = stage?.querySelector("canvas");
	if (!stage || !from?.width) return null;
	const picture = createEl("canvas", { attr: { width: from.width, height: from.height } }), x = picture.getContext("2d")!;
	x.fillStyle = getComputedStyle(stage).backgroundColor;
	x.fillRect(0, 0, picture.width, picture.height);
	x.drawImage(from, 0, 0);
	return { picture };
}

function note(text: string): HTMLElement { return createSpan({ cls: "np-missing", text }); }

function still(src: string, w: number, h: number): HTMLElement {
	const img = createEl("img", { attr: { src } });
	if (w && h) for (const [k, v] of [["width", w + "px"], ["height", h + "px"], ["max-width", "none"], ["max-height", "none"]]) img.style.setProperty(k, v, "important");
	return img;
}

async function picture(url: string): Promise<HTMLImageElement> {
	const img = new Image();
	img.src = url;
	await withTimeout(img.decode(), 20000, "Image decoding");
	return img;
}

/** The picture in shades of one colour, the same as the filter in figures.ts. */
async function tinted(src: string, [r, g, b]: number[]): Promise<string> {
	const img = await picture(src), k = Math.min(1, 1600 / Math.max(img.naturalWidth || 600, img.naturalHeight || 600));
	const c = createEl("canvas", { attr: { width: Math.max(1, Math.round((img.naturalWidth || 600) * k)), height: Math.max(1, Math.round((img.naturalHeight || 600) * k)) } }), x = c.getContext("2d")!;
	x.drawImage(img, 0, 0, c.width, c.height);
	const data = x.getImageData(0, 0, c.width, c.height), d = data.data, ramp = [r, g, b].map(tintRange);
	for (let i = 0; i < d.length; i += 4) {
		const light = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
		ramp.forEach(([low, high], n) => { d[i + n] = 255 * (low + (high - low) * light); });
	}
	x.putImageData(data, 0, 0);
	const out = c.toDataURL("image/png");
	c.width = c.height = 0;
	return out;
}

async function firstFrame(data: ArrayBuffer, type: string, at: number): Promise<HTMLCanvasElement> {
	const url = URL.createObjectURL(new Blob([data], { type }));
	const v = createEl("video", { attr: { playsinline: "" } });
	try {
		v.muted = true;
		v.preload = "auto";
		await withTimeout(new Promise<void>((res, rej) => {
			v.onerror = () => rej(new Error("The video could not be read"));
			v.onloadeddata = () => { v.currentTime = at || Math.min(0.1, (v.duration || 0) / 2); };
			v.onseeked = () => res();
			v.src = url;
			v.load();
		}), 15000, "Video");
		const c = createEl("canvas", { attr: { width: v.videoWidth, height: v.videoHeight } });
		c.getContext("2d")!.drawImage(v, 0, 0);
		return c;
	} finally { v.removeAttribute("src"); v.load(); URL.revokeObjectURL(url); }
}

/** A still with a play sign, or a dark box with a caption when there is no picture. */
function poster(from: HTMLCanvasElement | HTMLImageElement | null, w: number, h: number, caption: string): string {
	const c = createEl("canvas", { attr: { width: Math.round(w * 1.5), height: Math.round(h * 1.5) } }), x = c.getContext("2d")!;
	x.scale(1.5, 1.5);
	x.fillStyle = "#16181d";
	x.fillRect(0, 0, w, h);
	if (from) {
		const iw = from.width, ih = from.height, k = Math.min(w / iw, h / ih);
		x.drawImage(from, (w - iw * k) / 2, (h - ih * k) / 2, iw * k, ih * k);
	}
	const r = Math.min(w, h) * 0.11;
	x.fillStyle = "rgba(0,0,0,.55)";
	x.beginPath(); x.arc(w / 2, h / 2, r, 0, 7); x.fill();
	x.fillStyle = "#fff";
	x.beginPath(); x.moveTo(w / 2 - r * 0.32, h / 2 - r * 0.45); x.lineTo(w / 2 + r * 0.5, h / 2); x.lineTo(w / 2 - r * 0.32, h / 2 + r * 0.45); x.fill();
	if (caption) { x.font = "18px sans-serif"; x.textAlign = "center"; x.fillText(caption, w / 2, h / 2 + r + 34, w - 40); }
	return c.toDataURL("image/png");
}

/** Camera photos can use up all the memory on a phone, so cap them at a size that still looks sharp. */
async function shrink(url: string, bytes: number, max: number): Promise<string> {
	const img = await picture(url), big = Math.max(img.naturalWidth, img.naturalHeight);
	if (/^data:image\/(png|jpeg|gif|webp);/.test(url) && (big <= max || bytes < 400000)) return url;
	const k = Math.min(1, max / big);
	const c = createEl("canvas", { attr: { width: Math.max(1, Math.round(img.naturalWidth * k)), height: Math.max(1, Math.round(img.naturalHeight * k)) } });
	c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
	const out = /^data:image\/(jpeg|heic|heif)/.test(url) ? c.toDataURL("image/jpeg", 0.9) : c.toDataURL("image/png");
	c.width = c.height = 0;
	return out;
}
