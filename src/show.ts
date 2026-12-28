import { Modal, Notice, Platform, Scope, TFile, setIcon } from "obsidian";
import { Deck } from "./deck";
import { Ink } from "./ink";
import type NotePresenterPlugin from "./main";
import { parseSlides } from "./parse";
import { Pen } from "./pen";
import { Pictures } from "./picture";
import { LIGHT, Look, noteLook, readSlides } from "./settings";

/** Taps on these do what they normally do. */
const INTERACTIVE = "a, button, input, select, textarea, summary, [role=button], video, audio, iframe, webview, .manim-live-stage.is-interactive, .callout.is-collapsible > .callout-title, .is-scrolling, .np-ui";
const IDLE_MS = 2500;

export const clock = (ms: number) => { const s = Math.floor(ms / 1000), p = (n: number) => String(n).padStart(2, "0"); return `${s >= 3600 ? Math.floor(s / 3600) + ":" : ""}${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`; };

const keyboard = () => (navigator as unknown as { keyboard?: { lock?(keys: string[]): Promise<void>; unlock?(): void } }).keyboard;

/**
 * The full-screen presentation. It is a Modal because that brings its own keyboard scope
 * and closes with the back button on Android. The dialog itself stays hidden.
 */
export class Show extends Modal {
	deck!: Deck;
	lookNow!: Look;
	readonly started = Date.now();
	private root!: HTMLElement;
	private bar!: HTMLElement;
	private count!: HTMLElement;
	private progress!: HTMLElement;
	private notes!: HTMLElement;
	private overview: HTMLElement | null = null;
	private pen!: Pen;
	private ink!: Ink;
	private inkSlide = -1;
	private dot!: HTMLElement;
	private buttons: Record<string, HTMLElement> = {};
	private idle = 0;
	private undo: (() => void)[] = [];

	constructor(private plugin: NotePresenterPlugin, readonly file: TFile, private note: string, private startLine: number | null) {
		super(plugin.app);
		// The dialog's own scope closes it on Escape before the pen or the overview can use the key.
		this.scope = new Scope();
	}

	onOpen() {
		this.containerEl.addClass("np-modal");
		const root = this.root = this.containerEl.createDiv({ cls: "np-root np-show", attr: { "data-ignore-swipe": "true" } });
		const host = root.createDiv();
		this.deck = new Deck(this.app, host, this.file.path, { manim: this.plugin.settings.autoplayManim, onChange: () => this.changed() });
		this.pen = new Pen(this.deck);
		this.ink = new Ink(root, () => {
			const { pencil, pencilTime } = this.plugin.settings;
			return pencil === "off" || this.overview || this.pen.on || root.hasClass("is-dot") ? 0 : pencil === "slide" ? Infinity : pencilTime;
		});
		this.dot = root.createDiv({ cls: "np-dot" });
		this.spotEl = root.createDiv({ cls: "np-spot" });
		this.progress = root.createDiv({ cls: "np-progress" }).createDiv();
		this.notes = root.createDiv({ cls: "np-notes np-ui" });
		this.controls();
		this.deck.load();
		this.look();
		this.update(this.note);
		const line = this.startLine;
		this.deck.go(line === null ? 0 : Math.max(0, this.deck.slides.findIndex((s, i, all) => line <= s.to || i === all.length - 1)), { instant: true });
		this.pointer();
		this.keys();

		const changed = this.app.vault.on("modify", async (f) => { if (f === this.file) this.update(await this.app.vault.cachedRead(this.file)); });
		this.undo.push(() => this.app.vault.offref(changed));
		this.stayAwake();
		this.goFullscreen();
		this.wake();
	}

	onClose() {
		window.clearTimeout(this.idle);
		window.clearTimeout(this.spotTimer);
		window.cancelAnimationFrame(this.spotFrame);
		this.ink.close();
		this.deck.unload();
		this.undo.reverse().forEach((f) => f());
		this.root.remove();
		this.plugin.show = null;
		this.plugin.showChanged();
	}

	private update(note: string) {
		this.lookNow = noteLook(this.plugin.settings, note);
		this.deck.set(readSlides(note, this.lookNow), this.lookNow);
	}

	private look() {
		const look = noteLook(this.plugin.settings, this.note), body = document.body;
		this.root.toggleClass("has-tools", look.tools);
		this.root.toggleClass("has-progress", look.progress);
		if (look.theme === "auto") return;
		// Diagrams and Manim take their colours from the app theme, so make it match the slides.
		const dark = !LIGHT.includes(look.theme), was = body.hasClass("theme-dark");
		if (dark === was) return;
		const set = (on: boolean) => { body.toggleClass("theme-dark", on); body.toggleClass("theme-light", !on); };
		set(dark);
		this.undo.push(() => set(was));
	}

	private goFullscreen() {
		// On phones the presentation already covers the app, and iPhones have no full screen for web content.
		if (!Platform.isDesktopApp) return;
		this.enterFullscreen();
		// Escape also leaves full screen. That ends the show, unless Escape was for the pen or the overview.
		const left = () => { if (!document.fullscreenElement && Date.now() - this.escaped > 500) this.close(); };
		document.addEventListener("fullscreenchange", left);
		this.undo.push(() => {
			document.removeEventListener("fullscreenchange", left);
			keyboard()?.unlock?.();
			if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
		});
	}
	private escaped = 0;

	private enterFullscreen() {
		// With the key locked, Escape reaches us and full screen stays.
		void document.documentElement.requestFullscreen?.().then(() => keyboard()?.lock?.(["Escape"])).catch(() => {});
	}

	private toggleFullscreen() {
		if (document.fullscreenElement) { this.escaped = Date.now(); void document.exitFullscreen(); }
		else this.enterFullscreen();
	}

	private stayAwake() {
		type Lock = { release(): Promise<void> };
		const api = (navigator as unknown as { wakeLock?: { request(t: "screen"): Promise<Lock> } }).wakeLock;
		let lock: Lock | null = null, over = false;
		const ask = () => { if (document.visibilityState === "visible") api?.request("screen").then((l) => { if (over) void l.release(); else lock = l; }).catch(() => {}); };
		ask();
		document.addEventListener("visibilitychange", ask);
		this.undo.push(() => { over = true; document.removeEventListener("visibilitychange", ask); void lock?.release().catch(() => {}); });
	}

	private controls() {
		const bar = this.bar = this.root.createDiv({ cls: "np-bar np-ui" });
		const add = (id: string, icon: string, label: string, run: () => void, tool = false) => {
			const b = this.buttons[id] = bar.createEl("button", { cls: tool ? "np-tool" : "", attr: { "aria-label": label } });
			setIcon(b, icon);
			// Keep the focus where it is, or Space would press the button again.
			b.addEventListener("pointerdown", (e) => e.preventDefault());
			b.addEventListener("click", () => { run(); this.wake(); });
		};
		add("prev", "chevron-left", "Previous", () => this.deck.prev());
		this.count = bar.createEl("button", { cls: "np-count", attr: { "aria-label": "All slides" } });
		this.count.addEventListener("click", () => this.toggleOverview());
		add("next", "chevron-right", "Next", () => this.deck.next());
		add("pen", "pencil", "Pen", () => this.togglePen(), true);
		add("erase", "eraser", "Erase drawing", () => this.erase(), true);
		add("dot", "mouse-pointer-2", "Pointer", () => this.toggleDot(), true);
		add("notes", "sticky-note", "Notes", () => this.toggleNotes(), true);
		if (Platform.isDesktopApp) add("speaker", "monitor-speaker", "Speaker window", () => this.plugin.openSpeaker(), true);
		const time = bar.createSpan({ cls: "np-tool np-time" });
		const tick = () => time.setText(clock(Date.now() - this.started));
		tick();
		const timer = window.setInterval(tick, 1000);
		this.undo.push(() => window.clearInterval(timer));
		add("close", "x", "End", () => this.close());
	}

	private changed() {
		const d = this.deck, n = d.slides.length;
		if (!n) { this.notes.setText(""); this.count.setText("0 / 0"); return; }
		this.count.setText(`${d.index + 1} / ${n}`);
		this.progress.style.width = `${((d.index + 1) / n) * 100}%`;
		this.notes.setText(d.slides[d.index].notes || "No notes on this slide.");
		this.pen.show(d.index);
		if (this.inkSlide !== d.index) this.ink.clear();
		this.inkSlide = d.index;
		this.plugin.showChanged();
	}

	/** Shows the controls and the cursor for a moment. */
	private wake() {
		this.root.addClass("is-awake");
		window.clearTimeout(this.idle);
		this.idle = window.setTimeout(() => this.root.removeClass("is-awake"), IDLE_MS);
	}

	private pointer() {
		const root = this.root;
		let down: { x: number; y: number; free: boolean } | null = null;
		root.addEventListener("pointermove", (e) => {
			if (e.pointerType === "mouse") this.wake();
			this.dot.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
		});
		root.addEventListener("pointerdown", (e) => {
			const t = e.target as HTMLElement;
			this.dot.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
			down = e.button === 0 && e.isPrimary && !this.pen.on && !this.ink.takes(e) ? { x: e.clientX, y: e.clientY, free: !t.closest(INTERACTIVE) } : null;
		});
		root.addEventListener("pointercancel", () => { down = null; });
		// The tap that changed the slide must not go on to press what is now under the finger.
		let used = false;
		root.addEventListener("touchstart", () => { used = false; }, { passive: true });
		root.addEventListener("touchend", (e) => { if (used && e.cancelable) e.preventDefault(); used = false; }, { passive: false });
		root.addEventListener("pointerup", (e) => {
			const from = down;
			down = null;
			if (!from || this.overview) return;
			const dx = e.clientX - from.x, dy = e.clientY - from.y, touch = e.pointerType !== "mouse";
			if (touch && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) { used = true; if (dx < 0) this.forward(); else this.deck.prev(); return; }
			if (!from.free || Math.hypot(dx, dy) > 10 || root.hasClass("is-dot")) return;
			if (touch) this.wake();
			used = touch;
			if (e.clientX < root.clientWidth * 0.25) this.deck.prev(); else this.forward();
		});
		root.addEventListener("click", (e) => {
			const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a.internal-link");
			if (!a) return;
			e.preventDefault();
			const link = a.getAttribute("data-href") || a.getAttribute("href") || "";
			const here = /^#(.+)/.exec(link), i = here ? this.deck.slides.findIndex((s) => s.title.toLowerCase() === here[1].trim().toLowerCase()) : -1;
			if (i >= 0) { this.deck.go(i); return; }
			this.close();
			void this.app.workspace.openLinkText(link, this.file.path, "tab");
		});
	}

	private forward() {
		if (!this.deck.next()) this.wake();
	}

	/** Also called by the speaker window, which gets the key presses when it has the focus. */
	key(key: string, shift = false): boolean {
		const d = this.deck;
		if (this.overview && key !== "Escape" && key.toLowerCase() !== "o") return false;
		switch (key.length === 1 ? key.toLowerCase() : key) {
			case " ": if (shift) d.prev(); else this.forward(); break;
			case "ArrowRight": case "ArrowDown": case "PageDown": case "Enter": this.forward(); break;
			case "ArrowLeft": case "ArrowUp": case "PageUp": case "Backspace": d.prev(); break;
			case "Home": d.go(0); break;
			case "End": d.go(d.slides.length - 1); break;
			case "o": this.toggleOverview(); break;
			case "p": d.current?.togglePlay(); break;
			case "n": this.toggleNotes(); break;
			case "s": if (Platform.isDesktopApp) this.plugin.openSpeaker(); break;
			case "d": this.togglePen(); break;
			case "c": this.erase(); break;
			case "l": this.toggleDot(); break;
			case "f": if (Platform.isDesktopApp) this.toggleFullscreen(); break;
			case "b": case ".": this.root.toggleClass("is-blank", !this.root.hasClass("is-blank")); this.plugin.showChanged(); break;
			case "Escape":
				if (!this.overview && !this.pen.on) { this.close(); break; }
				this.escaped = Date.now();
				if (this.overview) this.toggleOverview(); else this.togglePen();
				break;
			default: return false;
		}
		return true;
	}

	private keys() {
		const listen = (e: KeyboardEvent) => {
			if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest?.("input, textarea, select")) return;
			if (this.key(e.key, e.shiftKey)) { e.preventDefault(); e.stopPropagation(); }
		};
		// Before Obsidian sees them, so that its own hotkeys and the dialog's Escape stay out of the way.
		window.addEventListener("keydown", listen, true);
		this.undo.push(() => window.removeEventListener("keydown", listen, true));
	}

	private pictures: Pictures | null = null;
	/** A small picture of what the audience sees, for the remote. */
	picture() { return (this.pictures ??= new Pictures(this.app, this.file, this.deck, () => this.ink.drawing || !!this.spotFrame)).take(() => this.root.hasClass("is-blank")); }

	private spotEl!: HTMLElement;
	/** Where the remote points, and where the dot is on its way there. */
	private spot = { x: 0.5, y: 0.5 };
	private shown = { x: 0.5, y: 0.5 };
	private spotTimer = 0;
	private spotFrame = 0;
	/** When the last move came, and the longest wait between moves of late. */
	private moved = 0;
	private gap = 0;

	/** Moves the pointer for the remote, by parts of the width of the screen. */
	remoteMove(x: number, y: number) {
		const w = this.root.clientWidth, h = this.root.clientHeight, s = this.spot, keep = (v: number) => Math.max(0, Math.min(1, v));
		s.x = keep(s.x + x * 1.2);
		s.y = keep(s.y + (y * 1.2 * w) / h);
		const now = performance.now(), wait = now - this.moved;
		this.moved = now;
		if (wait < 200) this.gap = Math.max(wait, this.gap * 0.98);
		this.showSpot();
		if (!this.spotFrame) this.glide(now - 16);
	}

	/** Wi-Fi delivers moves in bursts. The dot glides after them, more softly the more uneven they come. */
	private glide(last: number) {
		this.spotFrame = window.requestAnimationFrame((now) => {
			const w = this.root.clientWidth, h = this.root.clientHeight, s = this.spot, at = this.shown;
			const k = 1 - Math.exp(-Math.max(1, Math.min(50, now - last)) / Math.max(20, Math.min(70, this.gap * 0.8)));
			at.x += (s.x - at.x) * k;
			at.y += (s.y - at.y) * k;
			const there = Math.hypot((s.x - at.x) * w, (s.y - at.y) * h) < 0.2;
			if (there) { at.x = s.x; at.y = s.y; }
			this.spotEl.style.transform = `translate3d(${at.x * w}px, ${at.y * h}px, 0)`;
			if (there) this.spotFrame = 0; else this.glide(now);
		});
	}

	private showSpot() {
		if (!this.spotFrame) this.spotEl.style.transform = `translate3d(${this.shown.x * this.root.clientWidth}px, ${this.shown.y * this.root.clientHeight}px, 0)`;
		this.root.addClass("is-remote");
		window.clearTimeout(this.spotTimer);
		this.spotTimer = window.setTimeout(() => this.root.removeClass("is-remote"), IDLE_MS);
	}

	/** Presses what is under the pointer. Anywhere but on a link, video or button nothing happens, so that a slip does not change the slide. */
	remoteTap() {
		if (!this.root.hasClass("is-remote")) { this.showSpot(); return; }
		this.showSpot();
		const hit = document.elementFromPoint(this.spot.x * this.root.clientWidth, this.spot.y * this.root.clientHeight);
		const e = hit && this.root.contains(hit) ? hit.closest<HTMLElement>("a, button, [role=button], summary, video, .manim-live, input[type=checkbox], .callout.is-collapsible > .callout-title") : null;
		if (e?.matches("video, .manim-live")) this.deck.current?.togglePlay(e);
		else e?.click();
	}

	private erase() { this.pen.clear(); this.ink.clear(); }

	private togglePen() {
		this.pen.toggle();
		this.root.toggleClass("is-pen", this.pen.on);
		this.buttons.pen.toggleClass("is-on", this.pen.on);
		if (this.pen.on && this.root.hasClass("is-dot")) this.toggleDot();
	}
	private toggleDot() {
		const on = !this.root.hasClass("is-dot");
		if (on && this.pen.on) this.togglePen();
		this.root.toggleClass("is-dot", on);
		this.buttons.dot.toggleClass("is-on", on);
	}
	private toggleNotes() {
		const on = !this.root.hasClass("is-notes");
		this.root.toggleClass("is-notes", on);
		this.buttons.notes.toggleClass("is-on", on);
	}

	private toggleOverview() {
		if (this.overview) { this.overview.remove(); this.overview = null; return; }
		const o = this.overview = this.root.createDiv({ cls: "np-overview np-ui" });
		this.deck.slides.forEach((s, i) => {
			const b = o.createEl("button", { cls: i === this.deck.index ? "is-current" : "" });
			b.createSpan({ cls: "np-overview-number", text: String(i + 1) });
			b.createSpan({ text: s.title || "Untitled" });
			b.addEventListener("click", () => { this.toggleOverview(); this.deck.go(i); });
			if (i === this.deck.index) window.setTimeout(() => { b.scrollIntoView({ block: "center" }); b.focus(); }, 0);
		});
	}
}

export async function present(plugin: NotePresenterPlugin, file: TFile, line: number | null) {
	if (plugin.show) return;
	const note = await noteText(plugin, file);
	if (!parseSlides(note).length) { new Notice("This note has no slides yet. Write something, and put --- between slides."); return; }
	if (!plugin.settings.spotlight && /^slides?-layout: *["']?(spotlight|select)\b|(%%|<!--)\s*\.?slide\b[^%>]*\blayout=["']?(spotlight|select)\b/mi.test(note)) new Notice("This note uses the spotlight layout, which is an experiment. You can turn it on in the settings of Note Presenter.", 8000);
	plugin.show = new Show(plugin, file, note, line);
	plugin.show.open();
}

/** The note as it is in the editor, which can be a moment ahead of the file. */
export async function noteText(plugin: NotePresenterPlugin, file: TFile): Promise<string> {
	const ed = plugin.editorOf(file);
	return ed ? ed.getValue() : plugin.app.vault.cachedRead(file);
}
