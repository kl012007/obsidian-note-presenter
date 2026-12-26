import { Platform } from "obsidian";
import { PageDoc } from "./page";
import { nextFrame, sleep, stripControl, withTimeout } from "../util";

const XHTML = "http://www.w3.org/1999/xhtml";

/** iPadOS refuses canvases above about 16.7 million pixels. */
export const MAX_PIXELS = Platform.isMobile ? 16_000_000 : 40_000_000;

/**
 * Draws HTML to a canvas through an SVG <foreignObject>.
 * `el` is placed in the same html/body structure as the frame, so the same CSS applies.
 */
export async function rasterize(p: PageDoc, el: Element, w: number, h: number, scale: number, background: string | null): Promise<HTMLCanvasElement> {
	const fragment = new XMLSerializer().serializeToString(el);
	const cls = p.doc.body.className.replace(/[&"<]/g, "");
	const attr = (p.doc.body.getAttribute("style") || "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
	const rem = parseFloat(p.win.getComputedStyle(p.doc.documentElement).fontSize) || 16;
	const css = p.css.replace(/]]>/g, "]] >");
	// No viewBox: WebKit ignores SVG scaling for HTML content. Drawing the image larger than its
	// natural size scales correctly in every engine, and stays sharp because SVG is vector.
	const svg = stripControl(
		`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" style="font-size:${rem}px">` +
		`<foreignObject x="0" y="0" width="${w}" height="${h}"><html xmlns="${XHTML}" style="display:block"><style><![CDATA[${css}\nbody{background:transparent !important}]]></style>` +
		`<body class="${cls}" style="display:block;${attr}">${fragment}</body></html></foreignObject></svg>`);
	const img = new Image();
	await withTimeout(new Promise<void>((res, rej) => {
		img.onload = () => res();
		img.onerror = () => rej(new Error("A slide could not be drawn. Try another theme."));
		img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
	}), 60000, "Drawing a page");

	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, Math.round(w * scale));
	canvas.height = Math.max(1, Math.round(h * scale));
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("Not enough memory to draw the slide. Try a lower quality.");
	const draw = () => {
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, canvas.width, canvas.height); }
		ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
	};
	draw();
	// WebKit decodes fonts and images inside an SVG only after it is first drawn,
	// so redraw until two results in a row are the same.
	let prev = fingerprint(canvas), same = 0;
	for (let i = 0; i < 12 && same < 2; i++) {
		await (i < 2 ? nextFrame() : sleep(60));
		draw();
		const f = fingerprint(canvas);
		same = f === prev ? same + 1 : 0;
		prev = f;
	}
	return canvas;
}

function fingerprint(c: HTMLCanvasElement): number {
	const s = document.createElement("canvas");
	s.width = 160; s.height = 220;
	const x = s.getContext("2d", { willReadFrequently: true })!;
	x.drawImage(c, 0, 0, 160, 220);
	const d = x.getImageData(0, 0, 160, 220).data;
	let h = 0;
	for (let i = 0; i < d.length; i++) h = (Math.imul(h, 31) + d[i]) | 0;
	return h;
}

export function canvasBytes(c: HTMLCanvasElement, type: string, q?: number): Promise<Uint8Array> {
	return new Promise((res, rej) => c.toBlob((b) => {
		if (!b) return rej(new Error("The slide image could not be created. Try a lower quality."));
		b.arrayBuffer().then((a) => res(new Uint8Array(a)), rej);
	}, type, q));
}

export const freeCanvas = (c: HTMLCanvasElement) => { c.width = c.height = 0; };

export interface Box { x: number; y: number; w: number; h: number }

export const boxOf = (sheet: Element, e: Element | Range): Box => { const o = sheet.getBoundingClientRect(), r = e.getBoundingClientRect(); return { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height }; };

/**
 * Draws a slide, or only the parts in `pick`, cut to `box`.
 * Parts are drawn in place on their slide with the rest hidden, so they look exactly as they do there.
 */
export async function drawSheet(p: PageDoc, sheet: HTMLElement, scale: number, pick?: Element[], box: Box = { x: 0, y: 0, w: p.w, h: p.h }): Promise<HTMLCanvasElement> {
	pick?.forEach((e) => e.setAttribute("data-np-pick", ""));
	const copy = sheet.cloneNode(true) as HTMLElement;
	pick?.forEach((e) => e.removeAttribute("data-np-pick"));
	// Pictures that stay hidden only cost memory.
	if (pick) copy.querySelectorAll<HTMLImageElement>("img").forEach((i) => { if (i.style.height && !i.closest("[data-np-pick]")) i.removeAttribute("src"); });
	const cut = p.doc.createElement("div");
	cut.setAttribute("style", `position:relative;overflow:hidden;width:${box.w}px;height:${box.h}px`);
	const root = cut.appendChild(p.root.cloneNode(false) as HTMLElement);
	root.setAttribute("style", `position:absolute;left:${-box.x}px;top:${-box.y}px;width:${p.w}px;height:${p.h}px`);
	if (pick) root.classList.add("np-picking");
	root.appendChild(copy);
	return rasterize(p, cut, box.w, box.h, Math.min(scale, Math.sqrt(MAX_PIXELS / (box.w * box.h))), null);
}
