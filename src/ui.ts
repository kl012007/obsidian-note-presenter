import { App, Modal, Notice, Setting, TFile } from "obsidian";
import { ExportResult, exportSlides } from "./export";
import type NotePresenterPlugin from "./main";
import { ExportOptions, FORMATS, MANIM_EXPORT } from "./settings";
import { noteText } from "./show";
import { Cancelled, Progress } from "./util";

export class ExportModal extends Modal {
	private hasManim = false;
	constructor(private plugin: NotePresenterPlugin, private file: TFile) { super(plugin.app); }

	async onOpen() {
		this.titleEl.setText(`Export “${this.file.basename}”`);
		this.hasManim = /^\s*(`{3,}|~{3,})\s*manim\b/m.test(await noteText(this.plugin, this.file));
		this.draw();
	}

	private draw() {
		const el = this.contentEl, o = this.plugin.settings.export;
		el.empty();
		const save = () => { void this.plugin.saveSettings(); };
		new Setting(el).setName("Format").addDropdown((d) => d.addOptions(FORMATS).setValue(o.format).onChange((v) => { o.format = v as ExportOptions["format"]; save(); this.draw(); }));
		if (o.format === "pptx") new Setting(el).setName("Editable").setDesc(o.editable ? "Text, lists and tables can be changed in PowerPoint. Equations and diagrams are pictures." : "Each slide is one picture that looks exactly like it does here.")
			.addToggle((t) => t.setValue(o.editable).onChange((v) => { o.editable = v; save(); this.draw(); }));
		if (o.format === "pdf") new Setting(el).setName("Handout").setDesc("Upright pages with your notes under each slide.").addToggle((t) => t.setValue(o.handout).onChange((v) => { o.handout = v; save(); }));
		if (o.format === "html") el.createEl("p", { cls: "setting-item-description", text: "One file that presents itself in any browser, also offline and on phones." });
		if (o.format !== "html") new Setting(el).setName("Quality").addDropdown((d) => d.addOptions({ "1": "Small file", "1.5": "Full HD", "2": "High", "3": "4K" }).setValue(String(o.scale)).onChange((v) => { o.scale = Number(v); save(); }));
		if (this.hasManim) {
			const video = o.format === "pptx" || o.format === "html", { video: _, ...still } = MANIM_EXPORT;
			new Setting(el).setName("Manim scenes").setDesc("Anything but “Leave out” runs the Python code in this note.")
				.addDropdown((d) => d.addOptions(video ? MANIM_EXPORT : still).setValue(!video && o.manim === "video" ? "picture" : o.manim).onChange((v) => { o.manim = v as ExportOptions["manim"]; save(); }));
		}
		new Setting(el).addButton((b) => b.setButtonText("Export").setCta().onClick(() => { this.close(); void runExport(this.plugin, this.file, { ...o }); }));
	}
	onClose() { this.contentEl.empty(); }
}

let busy = false;

/** Covers the screen while the slides are drawn behind it. */
export async function runExport(plugin: NotePresenterPlugin, file: TFile, o: ExportOptions): Promise<ExportResult | null> {
	if (busy) { new Notice("An export is already running."); return null; }
	busy = true;
	let cancelled = false, skip = false;
	const cover = document.body.createDiv({ cls: "np-cover" });
	cover.createDiv({ cls: "np-spinner" });
	const msg = cover.createDiv({ text: "Starting…", attr: { "aria-live": "polite" } });
	const skipBtn = cover.createEl("button", { text: "Continue without waiting" });
	skipBtn.hide();
	skipBtn.onclick = () => { skip = true; skipBtn.disabled = true; };
	const stop = cover.createEl("button", { text: "Cancel" });
	stop.onclick = () => { cancelled = true; stop.disabled = true; msg.setText("Cancelling…"); };
	const progress: Progress = {
		set: (m) => { if (!cancelled) msg.setText(m); },
		check: () => { if (cancelled) throw new Cancelled(); },
		skippable: (on) => { skipBtn.toggle(on); return skip; },
	};
	try {
		const r = await exportSlides(plugin, file, o, progress);
		new ResultModal(plugin.app, r).open();
		return r;
	} catch (e) {
		if (e instanceof Cancelled) new Notice("Export cancelled.");
		else {
			console.error("Note Presenter:", e);
			new Notice("Export failed: " + (e instanceof Error ? e.message : String(e)), 10000);
		}
		return null;
	} finally { cover.remove(); busy = false; }
}

class ResultModal extends Modal {
	constructor(app: App, private r: ExportResult) { super(app); }
	onOpen() {
		const { contentEl: el, r } = this;
		this.titleEl.setText("Export finished");
		el.createEl("p", { text: r.file.path, cls: "np-path" });
		el.createEl("p", { cls: "setting-item-description", text: `${r.slides} slide${r.slides === 1 ? "" : "s"}, ${(r.blob.size / 1e6).toFixed(1)} MB` });
		if (r.warnings.length) {
			const w = el.createDiv({ cls: "np-warnings" });
			w.createEl("strong", { text: "Check these" });
			const ul = w.createEl("ul");
			r.warnings.forEach((t) => ul.createEl("li", { text: t }));
		}
		const files = [new File([r.blob], r.file.name, { type: r.blob.type })];
		let canShare = false;
		try { canShare = !!navigator.share && !!navigator.canShare?.({ files }); } catch { /* not supported */ }
		const openExternal = () => (this.app as unknown as { openWithDefaultApp?: (p: string) => void }).openWithDefaultApp?.(r.file.path);
		new Setting(el)
			.addButton((b) => b.setButtonText(canShare ? "Share" : "Open").setCta().onClick(async () => {
				// Sharing must start directly from the tap, so there is nothing to wait for before this call.
				try { if (canShare) await navigator.share({ files }); else openExternal(); }
				catch (e) { if ((e as Error).name !== "AbortError") openExternal(); }
			}))
			.addButton((b) => b.setButtonText("Done").onClick(() => this.close()));
	}
	onClose() { this.contentEl.empty(); }
}
