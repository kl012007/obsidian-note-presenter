import { Editor, MarkdownView, Notice, Platform, Plugin, TFile } from "obsidian";
import { parseSlides, slideAt } from "./parse";
import { Remote } from "./remote";
import { SAMPLE } from "./sample";
import { PresenterSettingTab, Settings, DEFAULTS, loadSettings } from "./settings";
import { Show, present } from "./show";
import { ExportModal } from "./ui";
import { PREVIEW, PreviewView, SPEAKER, SpeakerView } from "./views";

export default class NotePresenterPlugin extends Plugin {
	settings: Settings = { ...DEFAULTS };
	show: Show | null = null;
	private remote!: Remote;

	async onload() {
		this.settings = loadSettings(await this.loadData());
		this.addSettingTab(new PresenterSettingTab(this.app, this));
		this.registerView(PREVIEW, (leaf) => new PreviewView(leaf, this));
		this.registerView(SPEAKER, (leaf) => new SpeakerView(leaf, this));

		this.addRibbonIcon("presentation", "Present note", () => {
			const f = this.app.workspace.getActiveFile();
			if (f?.extension === "md") void present(this, f, null);
			else new Notice("Open a note first.");
		});
		this.remote = new Remote(this);
		this.addRibbonIcon("smartphone", "Presenter remote", () => this.remote.open());
		this.addCommand({ id: "remote", name: "Open remote", icon: "smartphone", callback: () => this.remote.open() });
		const onNote = (id: string, name: string, icon: string, run: (f: TFile) => void) => this.addCommand({
			id, name, icon, checkCallback: (checking) => {
				const f = this.app.workspace.getActiveFile();
				if (f?.extension !== "md") return false;
				if (!checking) run(f);
				return true;
			},
		});
		onNote("present", "Present note", "presentation", (f) => { void present(this, f, null); });
		onNote("present-here", "Present from the current slide", "play", (f) => { void present(this, f, this.editorOf(f)?.getCursor().line ?? null); });
		onNote("export", "Export slides…", "file-output", (f) => new ExportModal(this, f).open());
		this.addCommand({ id: "preview", name: "Open slide preview", icon: "panel-right", callback: () => { void this.openPreview(); } });
		this.addCommand({ id: "new-slide", name: "Insert new slide", icon: "plus-square", editorCallback: (ed: Editor) => {
			const { line } = ed.getCursor(), text = ed.getLine(line), at = { line, ch: text.length };
			// Without a blank line in between, Obsidian reads --- as an underline for a heading.
			const add = (text.trim() ? "\n\n" : "\n") + "---\n\n";
			ed.replaceRange(add, at);
			ed.setCursor(line + add.split("\n").length - 1, 0);
		} });
		this.addCommand({ id: "duplicate-slide", name: "Duplicate this slide", icon: "copy-plus", editorCallback: (ed: Editor) => {
			// The quickest way to a morph: copy a slide, then change the copy.
			const slides = parseSlides(ed.getValue()), s = slides[slideAt(slides, ed.getCursor().line)];
			if (!s) return;
			let last = Math.min(s.to, ed.lineCount()) - 1;
			while (last > s.from && !ed.getLine(last).trim()) last--;
			const text = ed.getRange({ line: s.from, ch: 0 }, { line: last, ch: ed.getLine(last).length }).trim();
			ed.replaceRange(`\n\n---\n${text}`, { line: last, ch: ed.getLine(last).length });
			ed.setCursor(last + 3, 0);
		} });
		this.addCommand({ id: "sample", name: "Create sample presentation", icon: "sparkles", callback: () => { void this.createSample(); } });

		this.registerEvent(this.app.workspace.on("file-menu", (menu, f) => {
			if (!(f instanceof TFile) || f.extension !== "md") return;
			menu.addItem((i) => i.setTitle("Present").setIcon("presentation").onClick(() => { void present(this, f, null); }));
			menu.addItem((i) => i.setTitle("Export slides…").setIcon("file-output").onClick(() => new ExportModal(this, f).open()));
		}));
	}

	onunload() { this.show?.close(); }

	async saveSettings() { await this.saveData(this.settings); }

	editorOf(file: TFile): Editor | null {
		const active = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (active?.file === file) return active.editor;
		for (const leaf of this.app.workspace.getLeavesOfType("markdown")) if (leaf.view instanceof MarkdownView && leaf.view.file === file) return leaf.view.editor;
		return null;
	}

	private async openPreview() {
		const { workspace } = this.app, open = workspace.getLeavesOfType(PREVIEW)[0];
		const leaf = open || (Platform.isPhone ? workspace.getRightLeaf(false) : workspace.getLeaf("split"));
		if (!leaf) return;
		await leaf.setViewState({ type: PREVIEW, active: false });
		if (Platform.isPhone || open) await workspace.revealLeaf(leaf);
	}

	openSpeaker() {
		if (this.app.workspace.getLeavesOfType(SPEAKER).length) return;
		const leaf = this.app.workspace.openPopoutLeaf({ size: { width: 900, height: 600 } });
		void leaf.setViewState({ type: SPEAKER, active: true });
	}

	showChanged() {
		this.remote.changed();
		const leaves = this.app.workspace.getLeavesOfType(SPEAKER);
		if (this.show) leaves.forEach((l) => { if (l.view instanceof SpeakerView) l.view.update(); });
		else leaves.forEach((l) => l.detach());
	}

	private async createSample() {
		let path = "";
		for (let i = 1; ; i++) {
			path = `Sample presentation${i > 1 ? " " + i : ""}.md`;
			if (!(await this.app.vault.adapter.exists(path))) break;
		}
		await this.app.workspace.getLeaf("tab").openFile(await this.app.vault.create(path, SAMPLE));
	}
}
