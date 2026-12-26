import { Slide } from "../parse";
import { morph } from "../morph";
import { Look, slideLook } from "../settings";
import { bufToBase64, escapeHtml } from "../util";
import { PageDoc } from "./page";
import { Media } from "./snapshot";

/** Runs inside the exported page. It is turned into text, so it can't use anything from outside. */
function player(morph: (a: HTMLElement, b: HTMLElement, ms: number, onEnd: () => void) => () => void) {
	const root = document.querySelector<HTMLElement>(".np-doc")!, sheets = Array.from(root.children) as HTMLElement[], count = document.querySelector(".np-web-count")!;
	const w = +root.dataset.w!, h = +root.dataset.h!, stepsOf = (s: HTMLElement) => Array.from(s.querySelectorAll<HTMLElement>("[data-step]"));
	let now = -1, step = 0, stop: (() => void) | null = null;
	const reveal = () => stepsOf(sheets[now]).forEach((e, i) => e.classList.toggle("np-hidden", i >= step));
	const go = (i: number, end = false) => {
		if (i < 0 || i >= sheets.length) return;
		stop?.();
		const old = i === now ? undefined : sheets[now], morphs = !!old && sheets[i < now ? now : i].hasAttribute("data-morph"), time = old ? +sheets[i < now ? now : i].dataset.morph! : 0;
		root.classList.toggle("np-web-fade", !!old && !morphs && sheets[i < now ? now : i].hasAttribute("data-fade"));
		sheets.forEach((s, n) => {
			s.classList.toggle("is-shown", n === i);
			s.querySelectorAll("video").forEach((v) => { if (n !== i) v.pause(); else if (v.hasAttribute("data-auto")) v.play().catch(() => { v.muted = true; v.play().catch(() => {}); }); });
			if (n !== i) s.querySelectorAll("iframe").forEach((f) => { f.src = f.src; });
		});
		now = i;
		step = end ? stepsOf(sheets[i]).length : 0;
		reveal();
		count.textContent = `${i + 1} / ${sheets.length}`;
		if (old && morphs) {
			old.classList.add("is-old");
			stop = morph(old.firstElementChild as HTMLElement, sheets[i].firstElementChild as HTMLElement, time, () => { stop = null; old.classList.remove("is-old"); });
		}
		history.replaceState(null, "", `#${i + 1}`);
	};
	const next = () => { if (step < stepsOf(sheets[now]).length) { step++; reveal(); } else go(now + 1); };
	const prev = () => { if (step > 0) { step--; reveal(); } else go(now - 1, true); };
	const fit = () => {
		const W = innerWidth, H = innerHeight, k = Math.min(W / w, H / h);
		root.style.transform = `translate(-50%,-50%) scale(${k})`;
		root.style.setProperty("--np-bleed-x", `${-Math.max(0, W / k - w) / 2 - 1}px`);
		root.style.setProperty("--np-bleed-y", `${-Math.max(0, H / k - h) / 2 - 1}px`);
	};
	// Pictures that are used more than once are in the file only once.
	const pics: string[] = JSON.parse(document.getElementById("np-pics")!.textContent!);
	root.querySelectorAll<HTMLImageElement>("img[data-pic]").forEach((e) => { e.src = pics[+e.dataset.pic!]; });
	// YouTube refuses to play inside a page that was opened from a file, so there it stays a link.
	if (location.protocol.startsWith("http")) document.querySelectorAll<HTMLElement>("a[data-player]").forEach((a) => {
		const f = document.createElement("iframe");
		f.src = a.dataset.player!;
		f.allow = "autoplay; fullscreen; picture-in-picture";
		f.referrerPolicy = "strict-origin-when-cross-origin";
		f.style.cssText = a.dataset.size!;
		a.replaceWith(f);
	});
	addEventListener("resize", fit);
	addEventListener("hashchange", () => { const i = +location.hash.slice(1) - 1; if (i !== now) go(i); });
	addEventListener("keydown", (e) => {
		if (e.ctrlKey || e.metaKey || e.altKey) return;
		if ([" ", "ArrowRight", "ArrowDown", "PageDown", "Enter"].includes(e.key)) { if (e.key === " " && e.shiftKey) prev(); else next(); }
		else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(e.key)) prev();
		else if (e.key === "Home") go(0);
		else if (e.key === "End") go(sheets.length - 1);
		else if (e.key === "f") { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen?.(); }
		else return;
		e.preventDefault();
	});
	let down: { x: number; y: number } | null = null;
	addEventListener("pointerdown", (e) => { down = e.button === 0 && e.isPrimary ? { x: e.clientX, y: e.clientY } : null; });
	addEventListener("pointerup", (e) => {
		if (!down) return;
		const dx = e.clientX - down.x, dy = e.clientY - down.y;
		down = null;
		if (e.pointerType !== "mouse" && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) { if (dx < 0) next(); else prev(); return; }
		if (Math.hypot(dx, dy) > 10 || (e.target as HTMLElement).closest("a, video, iframe, input, summary")) return;
		if (e.clientX < innerWidth * 0.25) prev(); else next();
	});
	fit();
	go(Math.min(sheets.length, Math.max(1, +location.hash.slice(1) || 1)) - 1);
}

const WEB_CSS = `
html, body { height: 100% !important; overflow: hidden !important; background: #000 !important; }
.np-doc { position: fixed !important; left: 50%; top: 50%; transform-origin: center; touch-action: pan-y; }
.np-doc > .np-sheet { position: absolute !important; inset: 0; overflow: visible !important; visibility: hidden; opacity: 0; }
.np-doc > .np-sheet.is-shown { visibility: visible; opacity: 1; }
.np-doc > .np-sheet.is-old { visibility: visible; opacity: 1; pointer-events: none; }
.np-web-fade > .np-sheet { transition: opacity .3s, visibility .3s !important; }
.np-doc .np-hidden { opacity: 0; }
.np-web-count { position: fixed; right: 12px; bottom: 8px; font: 12px system-ui, sans-serif; color: #888; mix-blend-mode: difference; }
@media print {
	@page { margin: 0; }
	html, body { height: auto !important; overflow: visible !important; }
	.np-doc { position: static !important; transform: none !important; height: auto !important; }
	.np-doc > .np-sheet { position: relative !important; visibility: visible; opacity: 1; overflow: hidden !important; break-after: page; }
	.np-doc .np-hidden { opacity: 1; }
	.np-web-count { display: none; }
	* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}`;

export function makeHtml(p: PageDoc, slides: Slide[], look: Look, media: Map<string, Media>, title: string, author: string): Blob {
	const root = p.root.cloneNode(true) as HTMLElement;
	root.dataset.w = String(p.w);
	root.dataset.h = String(p.h);
	root.style.width = p.w + "px";
	root.style.height = p.h + "px";
	Array.from(root.children).forEach((s, i) => {
		const { transition, time } = slideLook(look, slides[i].props);
		if (transition !== "none") s.setAttribute(transition === "morph" ? "data-morph" : "data-fade", String(time * 1000));
	});
	root.querySelectorAll<HTMLElement>("[data-np-media]").forEach((e) => {
		const m = media.get(e.dataset.npMedia!)!, size = e.getAttribute("style") || "";
		if (m.data || (m.url && m.mime)) {
			const v = document.createElement("video");
			v.setAttribute("src", m.data ? `data:${m.mime};base64,${bufToBase64(m.data)}` : m.url!);
			v.setAttribute("style", size);
			v.setAttribute("playsinline", "");
			if (m.background) for (const a of ["muted", "loop", "autoplay", "data-auto"]) v.setAttribute(a, "");
			else {
				v.setAttribute("controls", "");
				if (m.poster) v.setAttribute("poster", m.poster);
				if (m.loop) v.setAttribute("loop", "");
				if (look.autoplay) v.setAttribute("data-auto", "");
			}
			e.replaceWith(v);
		} else if (m.url) {
			const a = document.createElement("a");
			a.href = m.url;
			a.target = "_blank";
			a.rel = "noopener";
			const frame = m.youtube ? `https://www.youtube-nocookie.com/embed/${m.youtube}` : m.vimeo ? `https://player.vimeo.com/video/${m.vimeo}` : m.url;
			a.dataset.player = frame;
			a.dataset.size = size + ";border:0";
			e.replaceWith(a);
			a.appendChild(e);
		}
	});
	const uses = new Map<string, HTMLImageElement[]>(), pics: string[] = [];
	root.querySelectorAll("img").forEach((e) => { const s = e.getAttribute("src") || ""; if (s.startsWith("data:") && s.length > 2000) uses.set(s, [...(uses.get(s) || []), e]); });
	uses.forEach((all, src) => { if (all.length > 1) { all.forEach((e) => { e.removeAttribute("src"); e.dataset.pic = String(pics.length); }); pics.push(src); } });
	const body = p.doc.body, style = escapeHtml(body.getAttribute("style") || "");
	const html = `<!DOCTYPE html>
<html lang="${escapeHtml(document.documentElement.lang || "en")}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${escapeHtml(title)}</title>${author ? `\n<meta name="author" content="${escapeHtml(author)}">` : ""}
<style>
${(p.css + WEB_CSS + `\n@media print { @page { size: ${p.w}px ${p.h}px; } }`).replace(/<\/style/gi, "<\\/style")}
</style>
</head>
<body class="${escapeHtml(body.className)}" style="${style}">
${root.outerHTML}
<div class="np-web-count"></div>
<script type="application/json" id="np-pics">${JSON.stringify(pics).replace(/</g, "\\u003c")}</script>
<script>(${player.toString().replace(/<\/script/gi, "<\\/script")})(${morph.toString().replace(/<\/script/gi, "<\\/script")});</script>
</body>
</html>
`;
	return new Blob([html], { type: "text/html" });
}
