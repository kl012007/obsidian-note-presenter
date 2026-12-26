import { ItemView, TFile, WorkspaceLeaf, debounce, setIcon } from "obsidian";
import { Deck } from "./deck";
import type NotePresenterPlugin from "./main";
import { parseSlides, slideAt } from "./parse";
import { noteLook } from "./settings";
import { clock, noteText, present } from "./show";

export const PREVIEW = "note-presenter-preview";
export const SPEAKER = "note-presenter-speaker";

/** Shows the slide that the cursor is in, next to the note. */
export class PreviewView extends ItemView {
	private deck: Deck | null = null;
	private file: TFile | null = null;
	private count!: HTMLElement;

	constructor(leaf: WorkspaceLeaf, private plugin: NotePresenterPlugin) { super(leaf); }
	getViewType() { return PREVIEW; }
	getDisplayText() { return "Slide preview"; }
	getIcon() { return "presentation"; }

	async onOpen() {
		const el = this.contentEl;
		el.empty();
		el.addClass("np-preview");
		el.createDiv({ cls: "np-preview-deck" });
		const bar = el.createDiv({ cls: "np-preview-bar" });
		const button = (icon: string, label: string, run: () => void) => { const b = bar.createEl("button", { cls: "clickable-icon", attr: { "aria-label": label } }); setIcon(b, icon); this.registerDomEvent(b, "click", run); };
		button("chevron-left", "Previous", () => this.move(-1));
		this.count = bar.createSpan();
		button("chevron-right", "Next", () => this.move(1));
		button("play", "Present from here", () => { if (this.file && this.deck?.slides.length) void present(this.plugin, this.file, this.deck.slides[this.deck.index].from); });
		const update = debounce(() => { void this.update(); }, 300, true);
		this.registerEvent(this.app.workspace.on("editor-change", update));
		this.registerEvent(this.app.workspace.on("file-open", update));
		this.registerEvent(this.app.vault.on("modify", (f) => { if (f === this.file) update(); }));
		this.registerDomEvent(document, "selectionchange", debounce(() => this.follow(), 100, true));
		await this.update();
	}

	async onClose() { this.deck?.unload(); this.deck = null; }

	private async update() {
		const file = this.app.workspace.getActiveFile();
		if (file?.extension === "md" && file !== this.file) {
			this.file = file;
			if (this.deck) this.removeChild(this.deck);
			const box = this.contentEl.querySelector<HTMLElement>(".np-preview-deck")!;
			box.empty();
			this.deck = this.addChild(new Deck(this.app, box.createDiv(), file.path, { manim: false, onChange: () => this.count.setText(this.deck?.slides.length ? `${this.deck.index + 1} / ${this.deck.slides.length}` : "No slides") }));
		}
		if (!this.file || !this.deck) return;
		const note = await noteText(this.plugin, this.file), look = noteLook(this.plugin.settings, note);
		this.deck.set(parseSlides(note, look.speech), { ...look, autoplay: false, motion: false, transition: "none", ratio: look.ratio === "auto" ? "16:9" : look.ratio });
		if (this.deck.index < 0) this.move(0);
		this.follow();
	}

	private move(by: number) {
		const d = this.deck;
		if (d?.slides.length) d.go(Math.max(0, d.index) + by, { step: Infinity, instant: true });
	}

	private follow() {
		const ed = this.file && this.plugin.editorOf(this.file), d = this.deck;
		if (!ed || !d?.slides.length || !ed.hasFocus()) return;
		const i = slideAt(d.slides, ed.getCursor().line);
		if (i !== d.index || d.current?.step !== d.current?.steps.length) d.go(i, { step: Infinity, instant: true });
	}
}

/** Notes, clock and the next slide, in a window of its own. */
export class SpeakerView extends ItemView {
	private next: Deck | null = null;
	private notes!: HTMLElement;
	private count!: HTMLElement;
	private last = "";

	constructor(leaf: WorkspaceLeaf, private plugin: NotePresenterPlugin) { super(leaf); }
	getViewType() { return SPEAKER; }
	getDisplayText() { return "Speaker notes"; }
	getIcon() { return "monitor-speaker"; }

	async onOpen() {
		const el = this.contentEl;
		el.empty();
		el.addClass("np-speaker");
		const top = el.createDiv({ cls: "np-speaker-top" });
		this.count = top.createSpan();
		const time = top.createSpan({ cls: "np-speaker-time" });
		const now = top.createSpan();
		this.notes = el.createDiv({ cls: "np-speaker-notes" });
		const side = el.createDiv({ cls: "np-speaker-next" });
		side.createDiv({ text: "Next" });
		side.createDiv({ cls: "np-preview-deck" });
		const bar = el.createDiv({ cls: "np-speaker-bar" });
		for (const [icon, label, key] of [["chevron-left", "Previous", "ArrowLeft"], ["chevron-right", "Next", "ArrowRight"]]) {
			const b = bar.createEl("button", { attr: { "aria-label": label } });
			setIcon(b, icon);
			b.addEventListener("click", () => this.plugin.show?.key(key));
		}
		const tick = () => { time.setText(this.plugin.show ? clock(Date.now() - this.plugin.show.started) : "–"); now.setText(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })); };
		tick();
		this.registerInterval(window.setInterval(tick, 1000));
		el.tabIndex = -1;
		el.addEventListener("keydown", (e) => { if (!e.ctrlKey && !e.metaKey && !e.altKey && this.plugin.show?.key(e.key, e.shiftKey)) { e.preventDefault(); e.stopPropagation(); } });
		el.focus();
		this.update();
	}

	async onClose() { this.next?.unload(); this.next = null; }

	update() {
		const show = this.plugin.show;
		if (!this.count) return;
		if (!show?.deck?.slides.length) { this.count.setText("Not presenting"); this.notes.setText(""); return; }
		const { slides, index, current } = show.deck;
		this.count.setText(`${index + 1} / ${slides.length}${current?.steps.length ? ` · step ${current.step} of ${current.steps.length}` : ""}`);
		this.notes.setText(slides[index].notes || "No notes on this slide.");
		const box = this.contentEl.querySelector<HTMLElement>(".np-preview-deck")!, key = show.file.path;
		if (!this.next || this.last !== key) {
			if (this.next) this.removeChild(this.next);
			box.empty();
			this.last = key;
			this.next = this.addChild(new Deck(this.app, box.createDiv(), show.file.path, { manim: false, onChange: () => {} }));
		}
		const look = noteLook(this.plugin.settings, "");
		if (index + 1 >= slides.length) { box.addClass("is-end"); return; }
		box.removeClass("is-end");
		if (this.next.slides !== slides) this.next.set(slides, { ...look, ...show.lookNow, autoplay: false, motion: false, transition: "none", ratio: "16:9" });
		this.next.go(index + 1, { step: Infinity, instant: true });
	}
}
