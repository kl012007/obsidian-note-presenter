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
	const freeA = new Set(A.units), freeB = new Set(B.units), picsA = new Set(A.media), picsB = new Set(B.media);
	const pair = (x: Unit, y: Unit) => { pairs.push([x, y]); freeA.delete(x); freeB.delete(y); };
	const pairPics = (x: Media, y: Media) => { pics.push([x, y, x.kind === y.kind && !!x.key && x.key === y.key]); picsA.delete(x); picsB.delete(y); };
	for (const test of [(x: { id: string }, y: { id: string }) => !!x.id && x.id === y.id, (x: { key: string }, y: { key: string }) => !!x.key && x.key === y.key]) {
		for (const y of B.units) { const x = Array.from(freeA).find((u) => test(u, y)); if (x) pair(x, y); }
		for (const y of B.media) { const x = Array.from(picsA).find((m) => test(m, y) && (m.kind === y.kind || !!m.id)); if (x) pairPics(x, y); }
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
	for (const m of B.media) if (picsB.has(m)) appear(m.el, order++);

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

	// Pictures and shapes with a place of their own.
	type Fig = { el: HTMLElement; key: string; shape: boolean; slot: number; box: Box; tint: HTMLElement | null; src: string };
	const figs = (s: HTMLElement) => layers(s).flatMap((l) => Array.from(l.children) as HTMLElement[]).map((el): Fig => ({
		el, key: el.dataset.fig || "", shape: !el.matches(".is-img"), slot: +(el.dataset.slot || 0), tint: el.querySelector<HTMLElement>(".np-tint"), src: el.firstElementChild?.getAttribute("src") || "",
		box: { x: el.offsetLeft + el.offsetWidth / 2, y: el.offsetTop + el.offsetHeight / 2, w: el.offsetWidth, h: el.offsetHeight },
	}));
	const figsA = figs(a), turn = (e: HTMLElement) => css(e).rotate.replace("none", "0deg") || "0deg", see = (e: HTMLElement) => css(e).opacity;
	/** Leaves or comes in over the nearest edge, or grows in place if it is in the middle. */
	const outside = (f: Fig): Keyframe => {
		const W = b.offsetWidth, H = b.offsetHeight, { x, y, w, h } = f.box, way = [x + w / 2, W - x + w / 2, y + h / 2, H - y + h / 2], min = Math.min(...way), i = way.indexOf(min);
		if (f.shape && w >= W * 0.98 && h >= H * 0.98) return { opacity: 0 };
		if (min > 0.45 * (i < 2 ? W : H) + (i < 2 ? w : h) / 2) return { opacity: 0, scale: "0.6" };
		return { translate: [`${-min}px 0px`, `${min}px 0px`, `0px ${-min}px`, `0px ${min}px`][i] };
	};
	const still = (f: Fig): Keyframe => ({ opacity: see(f.el), scale: "1", translate: "0px 0px" });
	for (const f of figs(b)) {
		// The same picture, or else the same name.
		const n = figsA.findIndex((x) => x.key === f.key && x.shape === f.shape), old = n < 0 ? null : figsA.splice(n, 1)[0];
		// A small picture that goes round from one end of the row to the other leaves on one side and comes in on the other.
		if (old && old.slot * f.slot < 0) {
			const off = (e: Fig) => ({ opacity: 0, translate: `${Math.sign(e.slot) * e.box.w * 2}px 0px` });
			run(old.el, [still(old), off(old)], 0, 0.6);
			run(f.el, [off(f), still(f)], 0.4, 1);
			continue;
		}
		if (!old) { run(f.el, [{ ...still(f), ...outside(f) }, still(f)], 0.1, 1, "cubic-bezier(0.2, 0.7, 0.1, 1)"); continue; }
		if (f.shape) {
			const p = old.box, q = f.box, c = css(old.el), d = css(f.el);
			run(f.el, { left: [px(p.x - p.w / 2), px(q.x - q.w / 2)], top: [px(p.y - p.h / 2), px(q.y - q.h / 2)], width: [px(p.w), px(q.w)], height: [px(p.h), px(q.h)], borderRadius: [c.borderRadius, d.borderRadius], backgroundColor: [c.backgroundColor, d.backgroundColor], opacity: [c.opacity, d.opacity], rotate: [turn(old.el), turn(f.el)] });
			hide(old.el);
			continue;
		}
		// A picture that is mirrored on one of the two slides turns over on the way.
		const o = old.box, to = f.box, turned = old.el.matches(".is-flipped") === f.el.matches(".is-flipped") ? 1 : -1;
		run(f.el, { translate: [`${o.x - to.x}px ${o.y - to.y}px`, "0px 0px"], scale: [`${turned * o.w / (to.w || 1)} ${o.h / (to.h || 1)}`, "1 1"], rotate: [turn(old.el), turn(f.el)] });
		// A shadow is scaled with its picture, so it starts out smaller or larger to look the same.
		run(f.el, { filter: [css(old.el).filter.replace(/(-?[\d.]+)px/g, (_, v) => px((v * f.box.w) / (old.box.w || 1))), css(f.el).filter] });
		run(f.el, { opacity: [see(old.el), see(f.el)] });
		hide(old.el);
		if (old.src === f.src && !!old.tint === !!f.tint) { if (f.tint) run(f.tint, { opacity: [see(old.tint!), see(f.tint)] }); continue; }
		// Another picture or colour: a copy of the old one travels along and fades.
		const now = Array.from(f.el.children);
		if (old.src !== f.src) now.forEach((e) => run(e, { opacity: ["0", css(e).opacity] }, 0.1, 0.7));
		for (const e of Array.from(old.el.children)) {
			const copy = f.el.appendChild(e.cloneNode(true) as HTMLElement);
			copy.style.objectFit = "contain";
			undo.push(() => copy.remove());
			run(copy, { opacity: [css(e).opacity, "0"] }, 0.2, 0.8);
		}
	}
	for (const f of figsA) run(f.el, [still(f), { ...still(f), ...outside(f) }], 0, 0.9, "cubic-bezier(0.6, 0, 0.8, 0.3)");

	const look = (s: HTMLElement, bg: HTMLElement) => { const c = css(bg), d = win.getComputedStyle(bg, "::before"); return [c.backgroundColor, c.backgroundImage, d.content, d.backgroundImage, bg.innerHTML].join(); };
	if (look(a, bgA) !== look(b, bgB)) run(bgB, { opacity: [0, 1] }, 0, 0.9, "ease-in-out");
	for (const cls of ["np-footer", "np-number"]) {
		const x = part(a, cls), y = part(b, cls);
		if (x) { style(x, "z-index", "5"); if (y && x.textContent === y.textContent) hide(x); else run(x, { opacity: [1, 0] }, 0, 0.4); }
		if (y) { style(y, "z-index", "6"); if (!x || x.textContent !== y.textContent) run(y, { opacity: [0, 1] }, 0.4, 1); }
	}
	return end;
}
