import JSZip from "jszip";
import { App, Component, TFile, normalizePath } from "obsidian";
import { slideSize } from "../deck";
import type NotePresenterPlugin from "../main";
import { frontmatterLines, parseSlides } from "../parse";
import { ExportOptions, LIGHT, noteLook, slideLook } from "../settings";
import { noteText } from "../show";
import { SlideView } from "../slide";
import { Progress, nextFrame, sleep, withTimeout } from "../util";
import { makeHtml } from "./html";
import { Take, filmScene } from "./manim";
import { PageDoc, buildPageDoc } from "./page";
import { PdfWriter } from "./pdf";
import { makePptx } from "./pptx";
import { canvasBytes, drawSheet, freeCanvas } from "./raster";
import { Snapshots } from "./snapshot";
import { textOf } from "./text";

export interface ExportResult { file: TFile; blob: Blob; warnings: string[]; slides: number }

export async function exportSlides(plugin: NotePresenterPlugin, file: TFile, o: ExportOptions, progress: Progress): Promise<ExportResult> {
	const { app, settings } = plugin, body = document.body;
	const note = await noteText(plugin, file), look = noteLook(settings, note), slides = parseSlides(note, look.speech);
	if (!slides.length) throw new Error("This note has no slides.");
	const props = frontmatterLines(note) ? app.metadataCache.getFileCache(file)?.frontmatter : null;
	const title = String(props?.title || file.basename), author = [props?.author ?? props?.authors ?? []].flat().map(String).join(", ");
	const { w, h } = slideSize(look.ratio === "auto" ? "16:9" : look.ratio);
	// A handout has room for the notes on an upright A4 page.
	const handout = o.format === "pdf" && o.handout, pageH = handout ? Math.max(Math.round(w * Math.SQRT2), h + 400) : h;
	const warnings = new Set<string>(), warn = (s: string) => { warnings.add(s); };

	const wasDark = body.hasClass("theme-dark"), dark = look.theme === "auto" ? wasDark : !LIGHT.includes(look.theme);
	const setDark = (on: boolean) => { body.toggleClass("theme-dark", on); body.toggleClass("theme-light", !on); };
	const comp = new Component(), host = createDiv({ cls: "np-root np-export" });
	host.style.width = w + "px";
	let p: PageDoc | null = null;
	comp.load();
	try {
		if (dark !== wasDark) setDark(dark);
		progress.set("Rendering…");
		body.appendChild(host);
		const views = slides.map((s, i) => {
			const sheet = host.createDiv({ cls: "np-sheet" });
			sheet.style.width = w + "px";
			sheet.style.height = h + "px";
			const v = comp.addChild(new SlideView(app, s, i, slides.length, { ...look, motion: false }, file.path, sheet));
			v.el.addClass("is-active");
			v.resize(w, h);
			return v;
		});
		await Promise.all(views.map((v) => v.ready));
		views.forEach((v) => v.showSteps(Infinity));
		const left = await settle(host, settings.waitSeconds * 1000, progress);
		if (left && left !== "TikZ diagrams") warn(`Stopped waiting for ${left}. Some content may be missing.`);
		if (document.fonts) await withTimeout(document.fonts.ready, 5000, "Fonts").catch(() => {});
		await nextFrame();
		views.forEach((v) => v.fit());

		const takes = new Map<Element, Take | null>(), scenes = Array.from(host.querySelectorAll<HTMLElement>(".manim-live"));
		if (o.manim !== "none") for (let i = 0; i < scenes.length; i++) {
			// Manim Live stops scenes that are off screen, so bring this one into view.
			host.style.top = -(scenes[i].closest<HTMLElement>(".np-sheet")!.offsetTop) + "px";
			await nextFrame();
			await sleep(50);
			takes.set(scenes[i], await filmScene(scenes[i], o.manim === "video" && (o.format === "pptx" || o.format === "html"), settings.waitSeconds * 1000, `Playing Manim scene ${i + 1} of ${scenes.length}`, progress, warn));
		}
		else if (scenes.length) warn("Manim scenes were left out. You can choose a picture or a video of them in the export window.");

		progress.set("Collecting pictures and videos…");
		const shots = new Snapshots(app, file, takes, warn, progress), root = createDiv({ cls: "np-root np-doc" });
		for (const v of views) {
			v.steps.forEach((e) => e.setAttribute("data-step", ""));
			const sheet = root.createDiv({ cls: "np-sheet" });
			sheet.style.width = w + "px";
			sheet.style.height = pageH + "px";
			const slide = await shots.take(v.el);
			if (!handout) { sheet.appendChild(slide); continue; }
			sheet.addClass("np-handout");
			const box = sheet.createDiv({ cls: "np-sheet" });
			box.style.height = h + "px";
			box.appendChild(slide);
			sheet.createDiv({ cls: "np-handout-notes", text: v.slide.notes }).style.height = pageH - h + "px";
		}
		const bodyClass = body.className.split(/\s+/).filter((c) => !/^(is-(mobile|phone|tablet|ios|android|focused|fullscreen|hidden-frameless|frameless|maximized|translucent)|mod-(macos|windows|linux)|show-.*|emulate-mobile)$/.test(c)).join(" ");
		p = await buildPageDoc(root, w, pageH, bodyClass, body.getAttribute("style") || "");
		p.root.querySelectorAll<HTMLElement>(".np-handout-notes").forEach((e) => { for (let size = 26; size > 10 && e.scrollHeight > e.clientHeight; size--) e.style.fontSize = size + "px"; });

		let blob: Blob, ext: string = o.format;
		if (o.format === "pptx") blob = await makePptx({ p, notes: slides.map((s) => s.notes), media: shots.media, title, author, editable: o.editable, scale: o.scale, transitions: slides.map((s) => slideLook(look, s.props).transition) }, progress, warn);
		else if (o.format === "html") blob = makeHtml(p, slides, look, shots.media, title, author);
		else if (o.format === "pdf") blob = await makePdf(p, slides.map((s) => s.title), title, author, o.scale, progress);
		else {
			const r = await makePng(p, file.basename, o.scale, progress);
			blob = r.blob;
			ext = r.ext;
		}
		progress.check();
		progress.set("Saving…");
		return { file: await save(app, file, settings.folder, file.basename, ext, blob), blob, warnings: Array.from(warnings), slides: slides.length };
	} finally {
		if (dark !== wasDark) setDark(wasDark);
		p?.destroy();
		comp.unload();
		host.remove();
	}
}

async function makePdf(p: PageDoc, titles: string[], title: string, author: string, scale: number, progress: Progress): Promise<Blob> {
	const out = new PdfWriter(p.w, p.h);
	for (let i = 0; i < p.sheets.length; i++) {
		progress.check();
		progress.set(`Drawing slide ${i + 1} of ${p.sheets.length}…`);
		const c = await drawSheet(p, p.sheets[i], scale);
		out.addPage({ jpeg: await canvasBytes(c, "image/jpeg", 0.92), pxW: c.width, pxH: c.height, ...textOf(p, p.sheets[i]) });
		freeCanvas(c);
	}
	return out.finish({ title, author }, titles.map((t, i) => ({ title: t || `Slide ${i + 1}`, level: 1, page: i, y: 0 })));
}

async function makePng(p: PageDoc, name: string, scale: number, progress: Progress): Promise<{ blob: Blob; ext: string }> {
	const zip = new JSZip(), digits = String(p.sheets.length).length;
	for (let i = 0; i < p.sheets.length; i++) {
		progress.check();
		progress.set(`Drawing slide ${i + 1} of ${p.sheets.length}…`);
		const c = await drawSheet(p, p.sheets[i], scale), bytes = await canvasBytes(c, "image/png");
		freeCanvas(c);
		if (p.sheets.length === 1) return { blob: new Blob([bytes as BlobPart], { type: "image/png" }), ext: "png" };
		zip.file(`${name} ${String(i + 1).padStart(digits, "0")}.png`, bytes);
	}
	return { blob: await zip.generateAsync({ type: "blob", mimeType: "application/zip" }), ext: "zip" };
}

/** What is still being drawn, as a short label, or "" when nothing is known to be pending. */
function pending(host: HTMLElement): string {
	// TikZJax shows an animated SVG while it compiles.
	if (host.querySelector('script[type="text/tikz"], .block-language-tikz svg animate')) return "TikZ diagrams";
	for (const m of Array.from(host.querySelectorAll(".mermaid"))) if (!m.querySelector("svg") && !m.querySelector(".mermaid-error")) return "Mermaid diagrams";
	for (const i of Array.from(host.querySelectorAll("img"))) if (i.getAttribute("src") && !i.complete) return "images";
	for (const e of Array.from(host.querySelectorAll<HTMLElement>(".is-loading, .loading-indicator"))) if (e.offsetParent) return "embedded content";
	return "";
}

async function settle(host: HTMLElement, maxMs: number, progress: Progress): Promise<string> {
	const start = Date.now();
	let last = start;
	// TikZJax swaps each script for a loader. If it sees a script twice (as with embedded notes), the
	// finished drawing goes to a detached loader and the visible one spins forever. Putting the script
	// back once fixes that, and costs nothing because TikZJax caches finished drawings.
	const loaders = new Map<Element, { script: HTMLScriptElement; at: number }>(), rescued = new WeakSet<Element>();
	const obs = new MutationObserver((records) => {
		last = Date.now();
		for (const r of records) {
			const script = Array.from(r.removedNodes).find((n) => n instanceof HTMLScriptElement && n.type === "text/tikz") as HTMLScriptElement | undefined;
			const loader = Array.from(r.addedNodes).find((n) => n.nodeName.toLowerCase() === "svg") as Element | undefined;
			if (script && loader) loaders.set(loader, { script, at: Date.now() });
		}
	});
	const rescue = () => loaders.forEach(({ script, at }, loader) => {
		if (!loader.isConnected) { loaders.delete(loader); return; }
		if (rescued.has(script) || Date.now() - at < 1500) return;
		loaders.delete(loader);
		const again = document.createElement("script");
		for (const a of Array.from(script.attributes)) again.setAttribute(a.name, a.value);
		rescued.add(again);
		again.textContent = script.textContent;
		loader.replaceWith(again);
	});
	obs.observe(host, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["src", "d"] });
	try {
		for (;;) {
			progress.check();
			rescue();
			const p = pending(host), waited = Date.now() - start;
			if (!p && Date.now() - last > 600) return "";
			if (waited > maxMs || progress.skippable(waited > 4000)) return p || "content that keeps changing";
			progress.set(p ? `Waiting for ${p}… (${Math.round(waited / 1000)} s)` : "Rendering…");
			await sleep(150);
		}
	} finally { obs.disconnect(); progress.skippable(false); }
}

/** Saves next to earlier exports without ever replacing one. */
async function save(app: App, note: TFile, folder: string, base: string, ext: string, blob: Blob): Promise<TFile> {
	const dir = folder ? normalizePath(folder) : note.parent && note.parent.path !== "/" ? note.parent.path : "";
	if (dir && !(await app.vault.adapter.exists(dir))) await app.vault.createFolder(dir);
	let path = "";
	for (let i = 1; ; i++) {
		path = normalizePath(`${dir ? dir + "/" : ""}${base}${i > 1 ? ` ${i}` : ""}.${ext}`);
		if (!(await app.vault.adapter.exists(path))) break;
	}
	return app.vault.createBinary(path, await blob.arrayBuffer());
}
