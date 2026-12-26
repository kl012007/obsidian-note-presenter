/**
 * Moves everything that two slides share from its old place to its new one, and fades the rest.
 * Pictures and shapes with a place of their own also turn and change colour on the way, as in PowerPoint.
 * Text is matched word by word and formulas sign by sign, so a title can shrink into a corner and an equation can grow.
 *
 * This has to be one function that uses nothing from outside, because exported web pages get it as text.
 * It leaves both slides as it found them. Returns a function that ends it early.
 */
export function morph(a: HTMLElement, b: HTMLElement, ms: number, onEnd: () => void): () => void {
	type Atom = { el: HTMLElement; key: string; box: Box; size: number; font: string; color: string };
	type Unit = { el: HTMLElement; id: string; key: string; atoms: Atom[]; box: Box };
	type Media = { el: HTMLElement; id: string; kind: string; key: string; box: Box };
	type Box = { x: number; y: number; w: number; h: number };
	type Side = { units: Unit[]; media: Media[]; boxes: HTMLElement[] };
	const MEDIA = "img, svg:not(.svg-icon), canvas, video, iframe, webview, .manim-live, .np-missing";
	const UNIT = "li, p, h1, h2, h3, h4, h5, h6, pre, td, th, dt, dd, .callout-title, .math-block";
	const WHOLE = ":not(pre) > code, .svg-icon, .list-bullet, input, mjx-c, mjx-stretchy-v, mjx-stretchy-h, mjx-line";
	const EASE = "cubic-bezier(0.6, 0, 0.15, 1)";
	const undo: (() => void)[] = [], running: Animation[] = [];
	const win = b.ownerDocument.defaultView!, css = (e: Element) => win.getComputedStyle(e);
	let over = false;
	const end = () => {
		if (over) return;
		over = true;
		win.clearTimeout(timer);
		running.forEach((x) => x.cancel());
		undo.reverse().forEach((f) => f());
		onEnd();
	};
	const timer = win.setTimeout(end, ms);
	const run = (e: Element, frames: Keyframe[] | PropertyIndexedKeyframes, from = 0, to = 1, easing = EASE, pseudoElement?: string) => {
		try { running.push(e.animate(frames, { delay: from * ms, duration: Math.max(1, (to - from) * ms), easing, fill: "both", ...(pseudoElement ? { pseudoElement } : {}) })); } catch { /* This part cannot be animated here. */ }
	};
	const style = (e: HTMLElement, name: string, value: string) => {
		const was = e.style.getPropertyValue(name), how = e.style.getPropertyPriority(name);
		e.style.setProperty(name, value, "important");
		undo.push(() => { if (was) e.style.setProperty(name, was, how); else e.style.removeProperty(name); });
	};
	const part = (s: HTMLElement, cls: string) => s.querySelector<HTMLElement>(`:scope > .${cls}`);
	const [bgA, bgB, inA, inB] = [part(a, "np-bg"), part(b, "np-bg"), part(a, "np-content"), part(b, "np-content")];
	if (!inA || !inB || !bgA || !bgB || win.matchMedia("(prefers-reduced-motion: reduce)").matches) { end(); return end; }

	// Neither slide has a layer of its own, so their parts can be stacked in between each other.
	[bgA, bgB, inA, inB].forEach((e, i) => style(e, "z-index", String([0, 1, 5, 6][i])));
	const layers = (s: HTMLElement) => Array.from(s.querySelectorAll<HTMLElement>(":scope > .np-figs"));
	for (const [s, z] of [[a, 2], [b, 3]] as const) layers(s).forEach((e) => style(e, "z-index", String(e.matches(".is-front") ? z + 5 : z)));
	for (const c of [inA, inB]) [c, ...Array.from(c.querySelectorAll<HTMLElement>("*"))].forEach((e) => { if (!e.matches(".is-scrolling") && !e.closest(`${MEDIA}, mjx-container`) && css(e).overflow !== "visible") style(e, "overflow", "visible"); });

	const nameOf = (e: Element) => e.closest<HTMLElement>("[data-np-id]")?.dataset.npId || "";
	const measure = (e: Element, slide: HTMLElement): Box => {
		const r = e.getBoundingClientRect(), o = slide.getBoundingClientRect(), k = slide.offsetWidth / (o.width || 1);
		return { x: (r.left - o.left + r.width / 2) * k, y: (r.top - o.top + r.height / 2) * k, w: r.width * k, h: r.height * k };
	};
	/** Everything in a slide that can move by itself. Words get an element of their own until the end. */
	const collect = (slide: HTMLElement, content: HTMLElement): Side => {
		const found = new Map<HTMLElement, HTMLElement[]>(), pictures: HTMLElement[] = [];
		const texts: [Text, HTMLElement][] = [];
		const add = (e: HTMLElement, unit: HTMLElement) => { const l = found.get(unit); if (l) l.push(e); else found.set(unit, [e]); };
		const walk = (n: Node, unit: HTMLElement) => {
			if (n.nodeType === 3) { if (n.nodeValue!.trim()) { texts.push([n as Text, unit]); add(n as unknown as HTMLElement, unit); } return; }
			if (n.nodeType !== 1) return;
			const e = n as HTMLElement;
			if (e.matches(".np-hidden, mjx-assistive-mml, script, style") || css(e).display === "none") return;
			if (e.matches(MEDIA)) { pictures.push(e); return; }
			const inside = e.matches(UNIT) && !e.closest("mjx-container") ? e : e.matches("mjx-container") && unit === content ? e : unit;
			if (e.matches(WHOLE)) { add(e, inside); return; }
			Array.from(e.childNodes).forEach((k) => walk(k, inside));
		};
		Array.from(content.childNodes).forEach((n) => walk(n, content));
		// Long text would be slow in single words, and moves as whole paragraphs.
		const many = texts.reduce((n, [t]) => n + t.nodeValue!.split(/\s+/).length, 0) > 700, put = new Map<Node, HTMLElement[]>();
		const heights = new Map<HTMLElement, number>();
		if (!many) found.forEach((_, u) => heights.set(u, u.offsetHeight));
		const split = new Map<HTMLElement, [Text, HTMLElement][]>();
		if (!many) for (const [t, unit] of texts) {
			const box = t.ownerDocument.createElement("span"), words: HTMLElement[] = [];
			box.className = "np-words";
			for (const s of t.nodeValue!.split(unit.matches("pre") ? /(\s+|[^\w\s])/ : /(\s+)/)) {
				if (!s.trim()) { if (s) box.append(s); continue; }
				const w = t.ownerDocument.createElement("span");
				w.style.display = "inline-block";
				w.textContent = s;
				box.append(w);
				words.push(w);
			}
			t.replaceWith(box);
			put.set(t, words);
			split.set(unit, [...(split.get(unit) || []), [t, box]]);
		}
		const units: Unit[] = [];
		found.forEach((parts, unit) => {
			// Words that may not be cut, as in Chinese, would wrap differently. Then the paragraph stays in one piece.
			const same = !many && Math.abs(unit.offsetHeight - heights.get(unit)!) <= 2 || !split.has(unit) && !many;
			const back = () => (split.get(unit) || []).forEach(([t, box]) => box.replaceWith(t));
			if (!same) back(); else undo.push(back);
			const list = same ? parts.flatMap((e) => put.get(e) || [e]) : [unit];
			if (unit === content && !same) return;
			const atoms = list.map((e): Atom => {
				if (same && e.matches(":not(pre) > code")) style(e, "display", "inline-block");
				const c = css(e), is = (q: string): boolean => e.matches(q), text = e.textContent!.trim();
				const key = is("mjx-c") ? e.className : is(".list-bullet") ? "•" : is("mjx-line, mjx-stretchy-v, mjx-stretchy-h") ? e.tagName : is("code") ? "`" + text : is("input") ? "☐" : is(".svg-icon") ? e.innerHTML : text;
				return { el: e, key, box: { x: 0, y: 0, w: 0, h: 0 }, size: parseFloat(c.fontSize) || 16, font: [c.fontFamily, c.fontWeight, c.fontStyle].join(), color: c.color };
			});
			units.push({ el: unit, id: nameOf(unit), key: atoms.filter((x) => x.key !== "•").map((x) => x.key).join(" "), atoms, box: { x: 0, y: 0, w: 0, h: 0 } });
		});
		const media = pictures.map((e): Media => {
			const kind = e.matches(".manim-live") ? "manim" : e.tagName.toLowerCase();
			const key = kind === "svg" ? e.innerHTML.replace(/\s(?:id|[\w:-]+)="[^"]*(?:#|mermaid|pgf|clip|glyph)[^"]*"/g, "").replace(/\sid="[^"]*"/g, "") : e.getAttribute("src") || "";
			return { el: e, id: nameOf(e), kind, key, box: { x: 0, y: 0, w: 0, h: 0 } };
		});
		// Measure only when nothing changes any more.
		for (const u of units) { u.box = measure(u.el, slide); for (const x of u.atoms) x.box = measure(x.el, slide); }
		for (const m of media) m.box = measure(m.el, slide);
		return { units, media, boxes: Array.from(content.querySelectorAll<HTMLElement>("pre, .callout")).filter((e) => !e.closest(".np-hidden, .manim-live")) };
	};
	const A = collect(a, inA), B = collect(b, inB);

	const pairs: [Unit, Unit][] = [], pics: [Media, Media, boolean][] = [];
	const isPhoto = (m: Media) => m.kind === "img" || m.kind === "video", drawnB = B.media.filter((m) => !isPhoto(m));
	const freeA = new Set(A.units), freeB = new Set(B.units), picsA = new Set(A.media.filter((m) => !isPhoto(m))), picsB = new Set(drawnB);
	const pair = (x: Unit, y: Unit) => { pairs.push([x, y]); freeA.delete(x); freeB.delete(y); };
	const pairPics = (x: Media, y: Media) => { pics.push([x, y, x.kind === y.kind && !!x.key && x.key === y.key]); picsA.delete(x); picsB.delete(y); };
	for (const test of [(x: { id: string }, y: { id: string }) => !!x.id && x.id === y.id, (x: { key: string }, y: { key: string }) => !!x.key && x.key === y.key]) {
		for (const y of B.units) { const x = Array.from(freeA).find((u) => test(u, y)); if (x) pair(x, y); }
		for (const y of drawnB) { const x = Array.from(picsA).find((m) => test(m, y) && (m.kind === y.kind || !!m.id)); if (x) pairPics(x, y); }
	}
	// Then text that is mostly the same, best match first.
	const alike: [number, Unit, Unit][] = [];
	for (const x of Array.from(freeA).slice(0, 80)) for (const y of Array.from(freeB).slice(0, 80)) {
		const left = new Map<string, number>();
		let hit = 0, total = 0, old = 0;
		// A sign or a short word says less than a long one.
		const weight = (k: string) => k === "•" ? 0 : /^mjx/i.test(k) ? 3 : Math.min(6, k.length);
		for (const { key } of x.atoms) { left.set(key, (left.get(key) || 0) + 1); total += weight(key); }
		old = total;
		for (const { key } of y.atoms) { total += weight(key); const n = left.get(key) || 0; if (n) { hit += 2 * weight(key); left.set(key, n - 1); } }
		// Something short that is all there in something longer has grown, or the other way round.
		const less = Math.min(old, total - old), score = Math.max(hit / (total || 1), less >= 6 ? 0.6 * hit / 2 / less : 0);
		if (score >= 0.45) alike.push([score, x, y]);
	}
	alike.sort((p, q) => q[0] - p[0]).forEach(([, x, y]) => { if (freeA.has(x) && freeB.has(y)) pair(x, y); });
	// A diagram or scene that was replaced by another one.
	for (const kind of new Set(Array.from(picsB).map((m) => m.kind))) {
		const x = Array.from(picsA).filter((m) => m.kind === kind), y = Array.from(picsB).filter((m) => m.kind === kind);
		if (x.length === 1 && y.length === 1) pairPics(x[0], y[0]);
	}

	/** Shows `e`, whose own place is `own`, as if it were at `x`, `y` with another size. */
	const place = (own: Box, x: number, y: number, sx: number, sy = sx) => `translate(${x - own.x}px, ${y - own.y}px) scale(${sx}, ${sy})`;
	const hide = (e: Element) => run(e, { opacity: [0, 0] });
	const appear = (e: Element, i: number, from?: string) => {
		const t = 0.4 + Math.min(0.2, i * 0.04);
		run(e, { opacity: [0, 1] }, t, Math.min(1, t + 0.4), "ease-out");
		run(e, { transform: [from || "translateY(18px)", "none"] }, from ? 0 : t, from ? 1 : Math.min(1, t + 0.4), from ? EASE : "cubic-bezier(0.2, 0.8, 0.2, 1)");
	};

	// What stays on the old slide fades as a whole.
	run(inA, { opacity: [1, 0] }, 0, 0.45, "ease-out");
	for (const [x, y] of pairs) {
		// The longest row of words that both have, in the same order.
		const n = x.atoms.length, m = y.atoms.length, best = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
		for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) best[i][j] = x.atoms[i].key === y.atoms[j].key ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
		const scale = (x.atoms[0]?.size || 1) / (y.atoms[0]?.size || 1);
		const restA = (p: Atom) => run(p.el, { transform: ["none", place(p.box, y.box.x + (p.box.x - x.box.x) / scale, y.box.y + (p.box.y - x.box.y) / scale, 1 / scale)] });
		const restB = (p: Atom) => appear(p.el, 0, place(p.box, x.box.x + (p.box.x - y.box.x) * scale, x.box.y + (p.box.y - y.box.y) * scale, scale));
		let i = 0, j = 0;
		while (i < n || j < m) {
			const p = x.atoms[i], q = y.atoms[j];
			if (p && q && p.key === q.key) {
				const k = p.size / q.size, line = /^mjx-(line|str)/i.test(q.key);
				const from = line ? place(q.box, p.box.x, p.box.y, p.box.w / (q.box.w || 1), Math.max(0.05, p.box.h / (q.box.h || 1))) : place(q.box, p.box.x, p.box.y, k);
				run(q.el, { transform: [from, "none"], color: [p.color, q.color] });
				if (p.font === q.font) hide(p.el);
				else { run(p.el, { transform: ["none", place(p.box, q.box.x, q.box.y, 1 / k)] }); run(q.el, { opacity: [0, 1] }, 0, 0.4, "linear"); }
				i++; j++;
			} else if (j >= m || (i < n && best[i + 1][j] >= best[i][j + 1])) { restA(p); i++; }
			else { restB(q); j++; }
		}
	}
	/** The boxes of a flowchart, by what is written in them. */
	const nodes = (svg: Element) => {
		const out = new Map<string, SVGGraphicsElement>();
		svg.querySelectorAll<SVGGraphicsElement>("g").forEach((g) => { const t = g.textContent!.trim(); if (t && !out.has(t) && /(^|[\s-])node(\s|$)/.test(g.getAttribute("class") || "")) out.set(t, g); });
		return out;
	};
	const diagram = (x: Media, y: Media): boolean => {
		const was = nodes(x.el), now = nodes(y.el), shared = new Set<Element>();
		now.forEach((g, t) => {
			const old = was.get(t), p = old?.parentElement as SVGGraphicsElement | null | undefined, up = g.parentElement as unknown as SVGGraphicsElement;
			const m = old && up.getScreenCTM(), n = m && p!.getScreenCTM();
			if (!old || !m || !n) return;
			const c = g.getBBox(), t0 = g.transform.baseVal.consolidate()?.matrix, k = b.getBoundingClientRect().width / b.offsetWidth;
			const cx = (t0 ? t0.a * (c.x + c.width / 2) + t0.e : c.x + c.width / 2), cy = (t0 ? t0.d * (c.y + c.height / 2) + t0.f : c.y + c.height / 2);
			const from = measure(old, a), to = measure(g, b), end = t0 ? `matrix(${t0.a}, ${t0.b}, ${t0.c}, ${t0.d}, ${t0.e}, ${t0.f})` : "translate(0px)";
			const at = (dx: number, dy: number, s: number) => `translate(${cx + dx * k / m.a}px, ${cy + dy * k / m.d}px) scale(${s}) translate(${-cx}px, ${-cy}px) ${end}`;
			run(g, { transform: [at(from.x - to.x, from.y - to.y, n.a / m.a), at(0, 0, 1)] });
			hide(old);
			shared.add(g);
		});
		if (!shared.size) return false;
		// Arrows and new boxes come after the boxes have moved.
		const rest = (e: Element) => {
			if (shared.has(e) || e.matches("defs, style, marker, title")) return;
			if (Array.from(shared).some((g) => e.contains(g))) Array.from(e.children).forEach(rest); else run(e, { opacity: [0, 1] }, 0.55, 1, "ease-out");
		};
		rest(y.el);
		return true;
	};
	for (const [x, y, same] of pics) {
		if (!same && x.kind === "svg" && y.kind === "svg" && diagram(x, y)) continue;
		const fit = (p: Box, q: Box) => Math.min(p.w / (q.w || 1), p.h / (q.h || 1));
		run(y.el, { transform: [same ? place(y.box, x.box.x, x.box.y, x.box.w / (y.box.w || 1), x.box.h / (y.box.h || 1)) : place(y.box, x.box.x, x.box.y, fit(x.box, y.box)), "none"] });
		if (same) hide(x.el);
		else { run(x.el, { transform: ["none", place(x.box, y.box.x, y.box.y, fit(y.box, x.box))] }); run(y.el, { opacity: [0, 1] }, 0, 0.45, "ease-out"); }
	}
	let order = 0;
	for (const u of B.units) if (freeB.has(u)) { u.atoms.forEach((x) => appear(x.el, order)); order++; }
	for (const m of drawnB) if (picsB.has(m)) appear(m.el, order++);

	// The boxes behind code and callouts grow on their own, or their text would be stretched.
	const boxed = new Set<Element>(), px = (v: number) => v + "px";
	B.boxes.forEach((e) => {
		const kind = e.matches("pre") ? "pre" : ".callout", nth = B.boxes.filter((x) => x.matches(kind)).indexOf(e), old = A.boxes.filter((x) => x.matches(kind))[nth];
		if (!old) return;
		const p = measure(old, a), q = measure(e, b), c = css(e), d = css(old), box = b.ownerDocument.createElement("div");
		box.style.cssText = `position:absolute;z-index:4;pointer-events:none;border-radius:${c.borderTopLeftRadius}`;
		b.append(box);
		undo.push(() => box.remove());
		run(box, { left: [px(p.x - p.w / 2), px(q.x - q.w / 2)], top: [px(p.y - p.h / 2), px(q.y - q.h / 2)], width: [px(p.w), px(q.w)], height: [px(p.h), px(q.h)], backgroundColor: [d.backgroundColor, c.backgroundColor] });
		run(old, { backgroundColor: ["transparent", "transparent"] });
		run(e, { backgroundColor: ["transparent", "transparent"] });
		boxed.add(e);
	});
	// Lines and fills of tables, quotes and so on fade in without their text.
	const clear = (v: string) => v === "transparent" || /[,/]\s*0\)$/.test(v);
	inB.querySelectorAll<HTMLElement>("*").forEach((e) => {
		if (e.closest(`${MEDIA}, mjx-container, .np-hidden`) || e.closest(".np-words, .np-stat")) return;
		const c = css(e), f: PropertyIndexedKeyframes = {};
		if (!boxed.has(e) && !clear(c.backgroundColor)) f.backgroundColor = ["transparent", c.backgroundColor];
		if (c.backgroundImage !== "none") f.backgroundImage = ["none", c.backgroundImage];
		for (const s of ["Top", "Right", "Bottom", "Left"] as const) if (parseFloat(c[`border${s}Width`]) && !clear(c[`border${s}Color`])) f[`border${s}Color`] = ["transparent", c[`border${s}Color`]];
		if (Object.keys(f).length) run(e, f, 0.35, 0.9, "ease-out");
		if (e.matches("li")) run(e, { color: ["transparent", win.getComputedStyle(e, "::marker").color] }, 0.35, 0.9, "ease-out", "::marker");
	});

	const bars = (s: HTMLElement) => Array.from(s.querySelectorAll<HTMLElement>(".np-stat")).filter((e) => !e.closest(".np-hidden")), barsA = bars(inA);
	bars(inB).forEach((e, i) => {
		const old = barsA[i], fill = e.firstElementChild as HTMLElement;
		if (!old) { run(e, { opacity: [0, 1] }, 0.4, 0.8, "ease-out"); run(fill, { width: ["0%", fill.style.width] }, 0.4, 1); return; }
		const p = measure(old, a), q = measure(e, b);
		hide(old);
		run(e, { transform: [place(q, p.x, p.y, p.w / (q.w || 1), p.h / (q.h || 1)), "none"] });
		run(fill, { width: [(old.firstElementChild as HTMLElement).style.width, fill.style.width] });
	});

	// Pictures, wherever they are: in the text, with a place of their own, or behind everything. And shapes.
	type Pic = { el: HTMLElement; parts: HTMLElement[]; where: "text" | "fig" | "bg"; id: string; src: string; shape: boolean; slot: number; flip: boolean; tint: HTMLElement | null; box: Box };
	const turn = (e: HTMLElement) => css(e).rotate.replace("none", "0deg") || "0deg", see = (e: HTMLElement) => css(e).opacity;
	const list = (s: HTMLElement, bg: HTMLElement, side: Side): Pic[] => {
		const plain = { shape: false, slot: 0, flip: false, tint: null };
		const back = bg.querySelector<HTMLElement>(":scope > img, :scope > video");
		return [
			...layers(s).flatMap((l) => Array.from(l.children) as HTMLElement[]).filter((el) => !el.matches(".is-waiting")).map((el): Pic => ({
				el, parts: Array.from(el.children) as HTMLElement[], where: "fig", id: el.dataset.npId || "", shape: !el.matches(".is-img"), slot: +(el.dataset.slot || 0), flip: el.matches(".is-flipped"), tint: el.querySelector<HTMLElement>(".np-tint"),
				src: el.matches(".is-img") ? el.firstElementChild?.getAttribute("src") || "" : el.dataset.fig || "", box: { x: el.offsetLeft + el.offsetWidth / 2, y: el.offsetTop + el.offsetHeight / 2, w: el.offsetWidth, h: el.offsetHeight },
			})),
			...side.media.filter(isPhoto).map((m): Pic => ({ ...plain, el: m.el, parts: [m.el], where: "text", id: m.id, src: m.key, box: m.box })),
			...(back ? [{ ...plain, el: back, parts: [back], where: "bg" as const, id: "", src: back.getAttribute("src") || "", box: measure(back, s) }] : []),
		];
	};
	/** How the picture lies in its box: some are cut to fit, and some leave a part of the box empty. */
	type Rect = { l: number; t: number; w: number; h: number };
	const rect = (p: Box): Rect => ({ l: p.x - p.w / 2, t: p.y - p.h / 2, w: p.w, h: p.h });
	const ratio = (p: Pic) => { const e = p.parts[0] as HTMLImageElement & HTMLVideoElement; return (e.naturalWidth || e.videoWidth) / (e.naturalHeight || e.videoHeight) || p.box.w / (p.box.h || 1); };
	const fitted = (p: Box, r: number, cover: boolean): Rect => { const w = cover ? Math.max(p.w, p.h * r) : Math.min(p.w, p.h * r); return rect({ x: p.x, y: p.y, w, h: w / r }); };
	const drawn = (p: Pic): Rect => { const f = css(p.parts[0]).objectFit; return f === "cover" || f === "contain" ? fitted(p.box, ratio(p), f === "cover") : rect(p.box); };
	const cut = (p: Pic) => { const d = drawn(p); return Math.abs(d.w - p.box.w) > 1.5 || Math.abs(d.h - p.box.h) > 1.5; };
	const solid = (p: Pic) => p.parts[0].dataset.npSolid ? p.parts[0].dataset.npSolid === "yes" : p.parts[0].tagName === "VIDEO" || /^data:image\/(jpeg|avif|heic)|\.(jpe?g|avif|heic)([?#]|$)/i.test(p.src);
	const round = (p: Pic) => parseFloat(css(p.where === "fig" ? p.el : p.parts[0]).borderTopLeftRadius) || 0;
	const dims = (bg: HTMLElement) => bg.querySelector<HTMLElement>(":scope > .np-dim");

	const travel = (x: Pic, y: Pic) => {
		const same = x.src === y.src, p = x.box, q = y.box;
		if (same && !cut(x) && !cut(y) && x.where !== "bg" && y.where !== "bg" && !!x.tint === !!y.tint && Math.abs(p.w / p.h / (q.w / q.h) - 1) < 0.03) {
			// The same picture only has to be moved, which is the smoothest. If it is mirrored on one of the slides, it turns over on the way.
			const k = p.w / (q.w || 1);
			run(y.el, { translate: [`${p.x - q.x}px ${p.y - q.y}px`, "0px 0px"], scale: [`${x.flip === y.flip ? k : -k} ${p.h / (q.h || 1)}`, "1 1"], rotate: [turn(x.el), turn(y.el)], opacity: [see(x.el), see(y.el)], borderRadius: [px(round(x) / k), px(round(y))] });
			// A shadow is scaled with its picture, so it starts out smaller or larger to look the same.
			if (css(x.el).filter !== css(y.el).filter) run(y.el, { filter: [css(x.el).filter.replace(/(-?[\d.]+)px/g, (_, v) => px(v / k)), css(y.el).filter] });
			if (y.tint) run(y.tint, { opacity: [see(x.tint!), see(y.tint)] });
			hide(x.el);
			return;
		}
		// Otherwise a frame goes from one to the other. What is in it is never stretched: it is cut differently, or one picture fades into the other.
		const doc = b.ownerDocument, frame = doc.createElement("div"), photo = (solid(x) || x.where === "bg") && (solid(y) || y.where === "bg"), clip = same || photo || cut(x) || cut(y);
		frame.style.cssText = `position:absolute;pointer-events:none;isolation:isolate;overflow:${clip ? "hidden" : "visible"};z-index:${y.where === "bg" ? 2 : y.where === "fig" ? "auto" : 4}`;
		if (y.where === "fig") y.el.before(frame); else b.append(frame);
		undo.push(() => frame.remove());
		const box = (r: Rect) => ({ left: px(r.l), top: px(r.t), width: px(r.w), height: px(r.h) });
		run(frame, [
			{ ...box(rect(p)), borderRadius: px(round(x)), rotate: turn(x.el), opacity: see(x.el), filter: css(x.el).filter },
			{ ...box(rect(q)), borderRadius: px(round(y)), rotate: turn(y.el), opacity: see(y.el), filter: css(y.el).filter },
		]);
		const inside = (r: Rect, f: Box) => box({ ...r, l: r.l - (f.x - f.w / 2), t: r.t - (f.y - f.h / 2) });
		const fades = !same || !!x.tint !== !!y.tint || x.flip !== y.flip;
		const put = (from: Pic, start: Rect, end: Rect, comes: boolean) => from.parts.forEach((e) => {
			let copy: HTMLElement;
			if (e.tagName === "IMG") { copy = doc.createElement("img"); (copy as HTMLImageElement).decoding = "sync"; (copy as HTMLImageElement).src = (e as HTMLImageElement).src; }
			else if (e.tagName === "VIDEO") {
				// A copy of a video would have to load first, so this is the frame that it shows now.
				const v = e as HTMLVideoElement, c = doc.createElement("canvas");
				c.width = Math.min(1280, v.videoWidth || 16);
				c.height = Math.round((c.width * (v.videoHeight || 9)) / (v.videoWidth || 16));
				try { c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height); } catch { /* There is nothing to see yet. */ }
				copy = c;
			} else copy = e.cloneNode(true) as HTMLElement;
			const own = from.where === "fig" ? see(e) : "1";
			copy.style.cssText = `position:absolute;margin:0;max-width:none;max-height:none;border-radius:0;object-fit:fill;opacity:${own};filter:${e.style.filter || "none"};${from.flip ? "scale:-1 1;" : ""}${fades ? "mix-blend-mode:plus-lighter" : ""}`;
			frame.append(copy);
			run(copy, [inside(start, p), inside(end, q)]);
			if (fades) run(copy, { opacity: comes ? ["0", own] : [own, "0"] }, 0.15, 0.8, "linear");
		});
		if (fades) put(x, drawn(x), same ? drawn(y) : fitted(q, ratio(x), photo), false);
		put(y, same ? drawn(x) : fitted(p, ratio(y), photo), drawn(y), true);
		// The shade on a background comes and goes with it.
		const dimA = x.where === "bg" ? dims(bgA) : null, dimB = y.where === "bg" ? dims(bgB) : null;
		if (dimA || dimB) {
			const shade = frame.appendChild(doc.createElement("div"));
			shade.style.cssText = "position:absolute;inset:0;background:#000";
			run(shade, { opacity: [dimA ? see(dimA) : "0", dimB ? see(dimB) : "0"] });
			for (const d of [dimA, dimB]) if (d) hide(d);
		}
		for (const e of [x, y]) if (e.where === "bg") hide(e.el); else run(e.el, { opacity: ["0", "0"] });
	};
	/** Leaves or comes in over the nearest edge, or grows in place if it is in the middle. */
	const outside = (f: Pic): Keyframe => {
		const W = b.offsetWidth, H = b.offsetHeight, { x, y, w, h } = f.box, way = [x + w / 2, W - x + w / 2, y + h / 2, H - y + h / 2], min = Math.min(...way), i = way.indexOf(min);
		if (f.shape && w >= W * 0.98 && h >= H * 0.98) return { opacity: 0 };
		if (f.where === "text" || min > 0.45 * (i < 2 ? W : H) + (i < 2 ? w : h) / 2) return { opacity: 0, scale: "0.7" };
		return { translate: [`${-min}px 0px`, `${min}px 0px`, `0px ${-min}px`, `0px ${min}px`][i] };
	};
	const still = (f: Pic): Keyframe => ({ opacity: see(f.el), scale: "1", translate: "0px 0px" });

	const from = new Set(list(a, bgA, A)), to = new Set(list(b, bgB, B)), found: [Pic, Pic][] = [];
	const match = (x: Pic, y: Pic) => { found.push([x, y]); from.delete(x); to.delete(y); };
	const far = (x: Pic, y: Pic) => Math.hypot(x.box.x - y.box.x, x.box.y - y.box.y);
	// Two backgrounds blend into each other as a whole.
	const [backA, backB] = [from, to].map((s) => Array.from(s).find((e) => e.where === "bg"));
	if (backA && backB) { from.delete(backA); to.delete(backB); }
	// First what has the same name, then the same picture (the nearest one, if there are more), and then whatever took its place.
	for (const test of [(x: Pic, y: Pic) => !!x.id && x.id === y.id, (x: Pic, y: Pic) => !!x.src && x.src === y.src]) for (const y of Array.from(to)) {
		const x = Array.from(from).filter((e) => e.shape === y.shape && test(e, y)).sort((e, f) => far(e, y) - far(f, y))[0];
		if (x) match(x, y);
	}
	const rest = (s: Set<Pic>) => Array.from(s).filter((e) => !e.shape && !e.id && see(e.el) !== "0");
	// A photo and a figure without a background would only blur into each other.
	for (const photo of [true, false]) {
		const [restA, restB] = [from, to].map((s) => rest(s).filter((e) => (solid(e) || e.where === "bg") === photo));
		// With a different number of pictures, the largest ones belong together.
		if (restA.length !== restB.length) for (const l of [restA, restB]) l.sort((e, f) => f.box.w * f.box.h - e.box.w * e.box.h);
		restB.slice(0, restA.length).forEach((y, i) => match(restA[i], y));
	}

	for (const [x, y] of found) {
		if (x.slot * y.slot < 0) {
			// Goes round from one end of the row to the other: it leaves on one side and comes in on the other.
			const off = (e: Pic) => ({ opacity: 0, translate: `${Math.sign(e.slot) * e.box.w * 2}px 0px` });
			run(x.el, [still(x), off(x)], 0, 0.6);
			run(y.el, [off(y), still(y)], 0.4, 1);
		} else if (y.shape) {
			const p = rect(x.box), q = rect(y.box), c = css(x.el), d = css(y.el);
			run(y.el, { left: [px(p.l), px(q.l)], top: [px(p.t), px(q.t)], width: [px(p.w), px(q.w)], height: [px(p.h), px(q.h)], borderRadius: [c.borderRadius, d.borderRadius], backgroundColor: [c.backgroundColor, d.backgroundColor], opacity: [c.opacity, d.opacity], rotate: [turn(x.el), turn(y.el)] });
			hide(x.el);
		} else travel(x, y);
	}
	for (const f of to) if (f.where !== "bg") run(f.el, [{ ...still(f), ...outside(f) }, still(f)], 0.1, 1, "cubic-bezier(0.2, 0.7, 0.1, 1)");
	for (const f of from) if (f.where !== "bg") run(f.el, [still(f), { ...still(f), ...outside(f) }], 0, 0.9, "cubic-bezier(0.6, 0, 0.8, 0.3)");

	const look = (s: HTMLElement, bg: HTMLElement) => { const c = css(bg), d = win.getComputedStyle(bg, "::before"); return [c.backgroundColor, c.backgroundImage, d.content, d.backgroundImage, bg.innerHTML].join(); };
	if (look(a, bgA) !== look(b, bgB)) run(bgB, { opacity: [0, 1] }, 0, 0.9, "ease-in-out");
	for (const cls of ["np-footer", "np-number"]) {
		const x = part(a, cls), y = part(b, cls);
		if (x) { style(x, "z-index", "5"); if (y && x.textContent === y.textContent) hide(x); else run(x, { opacity: [1, 0] }, 0, 0.4); }
		if (y) { style(y, "z-index", "6"); if (!x || x.textContent !== y.textContent) run(y, { opacity: [0, 1] }, 0.4, 1); }
	}
	return end;
}
