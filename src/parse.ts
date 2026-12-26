/** Splits a note into slides. Nothing here needs Obsidian, so it can be tested on its own. */

export type SlideProps = Record<string, string | true>;

export interface Slide {
	/** The Markdown to show, without notes and settings. */
	md: string;
	/** Speaker notes, from %% comments %% and, in speech mode, from plain paragraphs. */
	notes: string;
	/** What was written in %% slide … %%. */
	props: SlideProps;
	title: string;
	/** Pictures and shapes with a place of their own, from back to front. */
	figures: Figure[];
	/** For layout=spotlight: every picture that takes a turn, and the one on this slide (-1 for none). */
	spotlight?: { cast: string[]; pick: number; before: string; after: string };
	/** Lines in the note, from 0. */
	from: number;
	to: number;
}

export interface Figure { kind: "img" | "box" | "circle"; src: string; props: SlideProps }

const FENCE = /^\s*(?:> ?)*(`{3,}|~{3,})(.*)$/;
/** Fenced code and inline code come first, so that comments inside code are left alone. */
const COMMENTS = /(^|\n)[ \t]*(`{3,}|~{3,})[^\n]*\n(?:[\s\S]*?\n)?[ \t]*\2[`~]*[ \t]*(?=\n|$)|(`+)(?!`)[^\n]*?[^`\n]\3(?!`)|%%([\s\S]*?)%%|<!--([\s\S]*?)-->/g;

/** Number of lines that the YAML properties take up at the start. */
export function frontmatterLines(md: string): number {
	const m = /^\uFEFF?---[ \t]*\r?\n(?:[\s\S]*?\r?\n)?---[ \t]*(?:\r?\n|$)/.exec(md);
	return m ? m[0].replace(/\r?\n$/, "").split("\n").length : 0;
}

/** Calls back for each line that is ordinary Markdown: not in code, block math or a comment. */
function eachLine(lines: string[], start: number, onLine: (text: string, i: number) => void) {
	let fence = "", closer = "";
	for (let i = start; i < lines.length; i++) {
		const line = lines[i];
		const f = closer ? null : FENCE.exec(line);
		if (f && !fence) { fence = f[1]; continue; }
		if (fence) {
			if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !f[2].trim()) fence = "";
			continue;
		}
		const wasOpen = closer;
		for (const m of line.replace(/`[^`]*`/g, "").matchAll(/%%|\$\$|<!--|-->/g)) {
			if (closer) { if (m[0] === closer) closer = ""; }
			else if (m[0] !== "-->") closer = m[0] === "<!--" ? "-->" : m[0];
		}
		if (!wasOpen && !closer) onLine(line, i);
	}
}

export function parseProps(text: string): SlideProps {
	const out: SlideProps = {};
	for (const m of text.matchAll(/([\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|!?(\[\[[^\]]*\]\])|(\S+)))?/g))
		out[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? m[5] ?? true;
	return out;
}

const PLACED = /(?:^|\s)[xywh]=-?[\d.]/;
const SHAPE = /^\s*(box|circle)((?:\s+[\w-]+(?:=(?:"[^"]*"|'[^']*'|\S+))?)*\s+[xywh]=-?[\d.](?:"[^"]*"|'[^']*'|[^"'])*)$/i;

/** Takes the notes, settings, shapes and placed pictures out of a slide. */
function takeComments(src: string): { md: string; notes: string; props: SlideProps; figures: Figure[] } {
	const notes: string[] = [], shapes: Figure[] = [];
	const props: SlideProps = {};
	const md = src.replace(COMMENTS, (all, _nl, _fence, _tick, note?: string, html?: string) => {
		const body = note ?? html;
		if (body === undefined) return all;
		const own = /^\s*\.?slide(?::|\s|$)([\s\S]*)$/i.exec(body);
		const shape = SHAPE.exec(body);
		if (own) Object.assign(props, parseProps(own[1]));
		else if (shape) return `\u0001${shapes.push({ kind: shape[1].toLowerCase() as Figure["kind"], src: "", props: parseProps(shape[2]) }) - 1}\u0002`;
		else if (note !== undefined) { if (note.trim()) notes.push(note.trim()); }
		else return all;
		return "";
	});
	// Shapes and placed pictures are stacked in the order they are written in.
	const figures: Figure[] = [], lines = md.split("\n");
	eachLine(lines, 0, (line, i) => {
		lines[i] = line.replace(/(`+)(?!`).*?[^`]\1(?!`)|\u0001(\d+)\u0002|!\[\[([^\]|]+)\|([^\]]*)\]\]|!\[([^\]]*)\]\(([^)\s]+)\)/g, (all, _code, n?: string, file?: string, a?: string, b?: string, url?: string) => {
			if (n) { figures.push(shapes[+n]); return ""; }
			const place = a ?? b ?? "";
			if (!PLACED.test(place)) return all;
			figures.push({ kind: "img", src: file ?? url ?? "", props: parseProps(place) });
			return "";
		});
	});
	return { md: lines.join("\n").replace(/\u0001\d+\u0002/g, ""), notes: notes.join("\n\n"), props, figures };
}

/** `+` bullets appear one at a time. The marker survives rendering as an empty span. */
export const STEP = '<span class="np-step"></span>';

/** `^name` after a block, as in Obsidian's block links, ties it to the block with that name on the next slide. */
const NAME = /(^|\s)\^([\w-]+)[ \t]*$/;
const NAME_ONLY = /^\s*\^[\w-]+\s*$/;

function markSteps(md: string): string {
	const lines = md.split("\n");
	eachLine(lines, 0, (line, i) => { lines[i] = line.replace(NAME, (_, gap: string, name: string) => `${gap}<span class="np-id np-id-${name}"></span>`); });
	eachLine(lines, 0, (line, i) => {
		const m = /^([ \t]*)\+([ \t]+)(\S.*)$/.exec(line);
		if (m) lines[i] = `${m[1]}-${m[2]}${m[3]} ${STEP}`;
	});
	return lines.join("\n");
}

export const plainText = (s: string) => s.replace(NAME, "")
	.replace(/<[^>]*>/g, "").replace(/!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
	.replace(/^\s*(?:#{1,6}|[-+*>]|\d+[.)])\s+/, "").replace(/(\*\*|__|==|~~|`|\*|\$)/g, "").trim();

function titleOf(md: string): string {
	let heading = "", text = "";
	eachLine(md.split("\n"), 0, (line) => {
		if (!heading && /^ {0,3}#{1,6}\s+\S/.test(line)) heading = plainText(line);
		if (!text) text = plainText(line);
	});
	return (heading || text).slice(0, 120);
}

/** Cuts a layout=spotlight slide at its picture: text before it goes on the left, text after it on the right. */
function character(md: string): { src: string; before: string; after: string } {
	const lines = md.split("\n");
	let at = -1, src = "";
	eachLine(lines, 0, (line, i) => {
		if (/^ {0,3}\*{3,}[ \t]*$/.test(line)) { lines[i] = ""; return; }
		const m = at < 0 && /!\[\[([^\]|]+)[^\]]*\]\]|!\[[^\]]*\]\(([^)\s]+)[^)]*\)/.exec(line.replace(/(`+)(?!`).*?[^`]\1(?!`)/g, (c) => " ".repeat(c.length)));
		if (!m) return;
		at = i;
		src = m[1] ?? m[2];
		lines[i] = line.replace(m[0], "");
	});
	return at < 0 ? { src, before: lines.join("\n"), after: "" } : { src, before: lines.slice(0, at).join("\n"), after: lines.slice(at).join("\n") };
}

/** Every line of three or more dashes starts a new slide. `defaults` are slide settings from the properties of the note. */
export function parseSlides(note: string, speech = false, defaults: SlideProps = {}, spotlight = false): Slide[] {
	const lines = note.replace(/\r\n?/g, "\n").split("\n");
	const start = frontmatterLines(note);
	const breaks: number[] = [];
	const defs: { label: string; line: string; i: number }[] = [];
	eachLine(lines, start, (line, i) => {
		if (/^ {0,3}-{3,}[ \t]*$/.test(line)) breaks.push(i);
		const d = /^ {0,3}\[([^\]]+)\]:\s*\S/.exec(line);
		if (d) defs.push({ label: d[1], line, i });
	});
	const out: Slide[] = [];
	let from = start;
	for (const to of [...breaks, lines.length]) {
		const taken = takeComments(lines.slice(from, to).join("\n")), { props, figures } = taken;
		const said = speech ? takeSpeech(taken.md) : { md: taken.md, speech: "" }, { md } = said;
		const notes = [said.speech, taken.notes].filter(Boolean).join("\n\n");
		// Links and footnotes may be defined on another slide.
		const missing = defs.filter((d) => (d.i < from || d.i >= to) && md.includes(`[${d.label}]`)).map((d) => d.line);
		if (md.trim() || notes || figures.length || Object.keys(props).length)
			out.push({ md: markSteps(md).trim() + (missing.length ? "\n\n" + missing.join("\n") : ""), notes, props: { ...defaults, ...props }, figures, title: titleOf(md) || plainText(notes.split("\n")[0]).slice(0, 120), from, to });
		from = to + 1;
	}
	const casts = new Map<string, string[]>();
	// It was called "select" in 1.2.0.
	for (const s of out) if (/^(spotlight|select)$/.test(String(s.props.layout))) {
		// This layout is an experiment that has to be turned on.
		if (!spotlight) { s.props.layout = "auto"; continue; }
		const { src, before, after } = character(s.md), group = String(s.props.group || ""), cast = casts.get(group) || [];
		casts.set(group, cast);
		if (src && !cast.includes(src)) cast.push(src);
		s.props.layout = "spotlight";
		s.spotlight = { cast, pick: cast.indexOf(src), before, after };
		// Without the movement there is little point in this layout.
		s.props.transition ??= "morph";
	}
	return out;
}

type Block = { kind: "heading" | "media" | "text" | "list"; text: string; indented: boolean };

const EMBED = /!\[\[[^\]]+\]\]|!\[[^\]]*\]\([^)]+\)/g;
const isNoteEmbed = (s: string) => { const m = /^!\[\[([^\]|#]*)/.exec(s); return !!m && !/\.(?!md$)\w+$/i.test(m[1].trim()); };

/** Splits Markdown at blank lines and headings, and says what each part is. */
function blocksOf(md: string): Block[] {
	const lines = md.split("\n"), plain = new Set<number>(), out: Block[] = [];
	eachLine(lines, 0, (_l, i) => plain.add(i));
	let cur: number[] = [];
	const flush = () => {
		if (!cur.length) return;
		const text = cur.map((i) => lines[i]).join("\n"), first = lines[cur[0]], before = out[out.length - 1];
		// A name on a line of its own belongs to what is above it.
		if (before && (NAME_ONLY.test(text) || /^\s*<span class="np-id [^>]*><\/span>\s*$/.test(text))) { before.text += "\n\n" + text; cur = []; return; }
		const code = /^\s*(?:`{3,}|~{3,})\s*(\w*)/.exec(first);
		const embeds = plain.has(cur[0]) ? text.match(EMBED) : null;
		const kind = code ? (/^(tikz|mermaid|manim)$/i.test(code[1]) ? "media" : "text")
			: /^ {0,3}#{1,6}\s/.test(first) ? "heading"
			: embeds && !text.replace(EMBED, "").replace(NAME, "").replace(/<span class="np-id [^>]*><\/span>/, "").trim() && !embeds.some(isNoteEmbed) ? "media"
			: /^\s*(?:[-*+]|\d+[.)])\s/.test(first) ? "list" : "text";
		out.push({ kind, text, indented: plain.has(cur[0]) && /^(?:\t| {4})/.test(first) });
		cur = [];
	};
	lines.forEach((line, i) => {
		const own = plain.has(i), before = cur.length ? cur[cur.length - 1] : -1;
		if (own && !line.trim()) { flush(); return; }
		// Code starts and ends a block of its own, except inside a list or a quote.
		if (cur.length && own !== plain.has(before) && /^\S/.test(own ? lines[before] : line)) flush();
		else if (!own && cur.length && !plain.has(before) && /^(`{3,}|~{3,})\s*\w+/.test(line) && /^(`{3,}|~{3,})\s*$/.test(lines[before])) flush();
		if (own && /^ {0,3}#{1,6}\s/.test(line)) { flush(); cur = [i]; flush(); return; }
		cur.push(i);
	});
	flush();
	return out;
}

export interface Columns { head: string; cells: string[]; kind: "stack" | "columns" | "split" | "grid" }

/**
 * Decides what goes where. A line of three asterisks starts a new column, and a heading before the first
 * column spans all of them. Without one, text and media go side by side, and several media make a grid.
 */
export function arrange(md: string, auto = true): Columns {
	const lines = md.split("\n");
	const breaks: number[] = [];
	eachLine(lines, 0, (line, i) => { if (/^ {0,3}\*{3,}[ \t]*$/.test(line)) breaks.push(i); });
	if (breaks.length) {
		let from = 0;
		const cells = [...breaks, lines.length].map((to) => { const c = lines.slice(from, to).join("\n").trim(); from = to + 1; return c; });
		const h = /^(?:#{1,6}[ \t]+[^\n]*(?:\n\s*|$))+/.exec(cells[0]);
		if (h) cells[0] = cells[0].slice(h[0].length).trim();
		return { head: h ? h[0].trim() : "", cells: h && !cells[0] ? cells.slice(1) : cells, kind: "columns" };
	}
	const stack: Columns = { head: "", cells: [md], kind: "stack" };
	if (!auto) return stack;
	const blocks = blocksOf(md), join = (b: Block[]) => b.map((x) => x.text).join("\n\n");
	const media = blocks.filter((b) => b.kind === "media"), words = blocks.filter((b) => b.kind !== "media");
	const body = words.filter((b) => b.kind !== "heading" && !/^\s*\[[^\]]+\]:/.test(b.text));
	if (!media.length) return stack;
	const a = blocks.indexOf(media[0]), z = blocks.indexOf(media[media.length - 1]);
	if (!body.length) {
		// Only headings before the media: they go on top.
		return media.length > 1 && blocks.slice(0, a).length === words.length ? { head: join(words), cells: media.map((m) => m.text), kind: "grid" } : stack;
	}
	if (z - a + 1 !== media.length) return stack;
	const first = blocks.slice(0, a).every((b) => b.kind === "heading"), last = z === blocks.length - 1;
	if (last) return { head: "", cells: [join(blocks.slice(0, a)), join(media)], kind: "split" };
	if (first) return { head: "", cells: [join(media), join([...blocks.slice(0, a), ...blocks.slice(z + 1)])], kind: "split" };
	return stack;
}

/** In speech mode plain paragraphs are what you say. Headings, lists, media and indented paragraphs stay on the slide. */
export function takeSpeech(md: string): { md: string; speech: string } {
	const speech: string[] = [], keep: string[] = [];
	let list = false;
	for (const b of blocksOf(md)) {
		if (b.kind === "text" && !b.indented && !/^\s*(?:`{3}|~{3}|>|\||<|\$\$|\*{3,}|_{3,}|\[[^\]]+\]:)/.test(b.text) && !/!\[/.test(b.text) && !/\n\s*\|?\s*:?-+:?\s*\|/.test(b.text)) speech.push(b.text.trim().replace(NAME, ""));
		// Obsidian would show an indented paragraph as code.
		else keep.push(b.kind === "text" && b.indented && !list ? b.text.replace(/^(?:\t| {4})/gm, "") : b.text);
		list = b.kind === "list" || (list && b.indented);
	}
	return { md: keep.join("\n\n"), speech: speech.join("\n\n") };
}

export const slideAt = (slides: Slide[], line: number) => Math.max(0, slides.findIndex((s, i) => line <= s.to || i === slides.length - 1));
