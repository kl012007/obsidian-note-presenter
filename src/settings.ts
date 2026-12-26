import { App, PluginSettingTab, Setting, parseYaml } from "obsidian";
import type NotePresenterPlugin from "./main";
import { SlideProps, frontmatterLines } from "./parse";

export const THEMES = { auto: "My Obsidian theme", light: "Light", dark: "Dark", paper: "Paper", chalk: "Chalkboard", aurora: "Aurora", neon: "Neon", poster: "Poster" };
export const LIGHT: string[] = ["light", "paper"];
export const TRANSITIONS = { none: "None", fade: "Fade", slide: "Slide", zoom: "Zoom", flip: "Flip" };
export const RATIOS = { auto: "Fit the screen", "16:9": "16:9", "16:10": "16:10", "4:3": "4:3", "1:1": "1:1", "9:16": "9:16" };
export const FORMATS = { pptx: "PowerPoint", pdf: "PDF", html: "Web page", png: "Images" };
export const MANIM_EXPORT = { picture: "Last picture", video: "Video", none: "Leave out" };

/** How a deck looks and behaves. A note can change these with slide-* properties. */
export interface Look {
	theme: keyof typeof THEMES;
	transition: keyof typeof TRANSITIONS;
	ratio: keyof typeof RATIOS;
	align: "center" | "top";
	/** Blocks move in, and theme backgrounds are animated. */
	motion: boolean;
	/** Show every list one item at a time. */
	steps: boolean;
	/** Plain paragraphs are spoken: they become notes and are not shown. */
	speech: boolean;
	numbers: boolean;
	progress: boolean;
	footer: string;
	/** Pen, pointer, notes and timer in the controls. */
	tools: boolean;
	autoplay: boolean;
}

export interface ExportOptions {
	format: keyof typeof FORMATS;
	/** PowerPoint only: text boxes and tables in place of one picture for each slide. */
	editable: boolean;
	/** PDF only: upright pages with the notes under each slide. */
	handout: boolean;
	manim: keyof typeof MANIM_EXPORT;
	/** Drawn pixels for each slide pixel. A slide is 1280 wide. */
	scale: number;
}

export interface Settings extends Look {
	style: "minimal" | "maximal";
	/** Not part of Look on purpose: a note must not be able to run its own code. */
	autoplayManim: boolean;
	folder: string;
	waitSeconds: number;
	export: ExportOptions;
}

export const PRESETS: Record<Settings["style"], Look> = {
	minimal: { theme: "auto", transition: "fade", ratio: "auto", align: "center", motion: false, steps: false, speech: false, numbers: false, progress: false, footer: "", tools: false, autoplay: false },
	maximal: { theme: "aurora", transition: "zoom", ratio: "auto", align: "center", motion: true, steps: true, speech: false, numbers: true, progress: true, footer: "", tools: true, autoplay: true },
};

export const DEFAULTS: Settings = {
	style: "minimal", ...PRESETS.minimal, autoplayManim: false, folder: "Exports", waitSeconds: 60,
	export: { format: "pptx", editable: true, handout: false, manim: "picture", scale: 1.5 },
};

export const loadSettings = (data: Partial<Settings> | null): Settings => ({ ...DEFAULTS, ...data, export: { ...DEFAULTS.export, ...data?.export } });

const isTrue = (v: unknown) => v === true || /^(true|yes|on|1)$/i.test(String(v));

/** Applies `theme`, `transition` and so on from a note or a slide, ignoring values that make no sense. */
export function applyLook(look: Look, props: Record<string, unknown>): Look {
	const out = { ...look };
	const pick = <K extends "theme" | "transition" | "ratio">(key: K, options: object) => {
		const v = String(props[key] ?? "").toLowerCase();
		if (v && Object.prototype.hasOwnProperty.call(options, v)) out[key] = v as Look[K];
	};
	pick("theme", THEMES);
	pick("transition", TRANSITIONS);
	pick("ratio", RATIOS);
	if (props.align === "center" || props.align === "top") out.align = props.align;
	for (const k of ["motion", "steps", "speech", "numbers", "progress", "tools", "autoplay"] as const) if (props[k] !== undefined && props[k] !== null) out[k] = isTrue(props[k]);
	if (props.footer !== undefined && props.footer !== null) out.footer = String(props.footer);
	// Light on dark, or the other way round, to make one slide stand out.
	if (isTrue(props.invert)) out.theme = (out.theme === "auto" ? document.body.hasClass("theme-dark") : !LIGHT.includes(out.theme)) ? "light" : "dark";
	return out;
}

/** The look of a note: the settings, then its slide-style, then its other slide-* properties. */
export function noteLook(settings: Settings, note: string): Look {
	const props: Record<string, unknown> = {};
	const n = frontmatterLines(note);
	if (n > 2) {
		try {
			const yaml = parseYaml(note.replace(/^\uFEFF/, "").split(/\r?\n/).slice(1, n - 1).join("\n")) || {};
			for (const [k, v] of Object.entries(yaml)) if (/^slides?-/i.test(k)) props[k.toLowerCase().replace(/^slides?-/, "")] = v;
			// YAML reads an unquoted 16:9 as a number in base 60.
			if (typeof props.ratio === "number") props.ratio = `${Math.floor(props.ratio / 60)}:${props.ratio % 60}`;
		} catch { /* The properties are being edited. */ }
	}
	const style = String(props.style ?? "").toLowerCase();
	return applyLook(style === "minimal" || style === "maximal" ? { ...PRESETS[style] } : settings, props);
}

export const slideLook = (look: Look, props: SlideProps): Look => applyLook(look, props);

export class PresenterSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: NotePresenterPlugin) { super(app, plugin); }

	display() {
		const el = this.containerEl, s = this.plugin.settings;
		el.empty();
		const save = () => { void this.plugin.saveSettings(); };
		type Flag = "motion" | "steps" | "speech" | "numbers" | "progress" | "tools" | "autoplay" | "autoplayManim";
		const toggle = (key: Flag, name: string, desc = "") =>
			new Setting(el).setName(name).setDesc(desc).addToggle((t) => t.setValue(s[key]).onChange((v) => { s[key] = v; save(); }));
		const choose = <K extends "theme" | "transition" | "ratio" | "align">(key: K, options: Record<string, string>, name: string, desc = "") =>
			new Setting(el).setName(name).setDesc(desc).addDropdown((d) => d.addOptions(options).setValue(s[key]).onChange((v) => { s[key] = v as Settings[K]; save(); }));

		new Setting(el).setName("Style").setDesc("Sets everything under “Look” in one go. You can still change each option afterwards.")
			.addDropdown((d) => d.addOptions({ minimal: "Minimal", maximal: "Maximal" }).setValue(s.style).onChange((v) => {
				s.style = v as Settings["style"];
				Object.assign(s, PRESETS[s.style], { footer: s.footer, speech: s.speech });
				save();
				this.display();
			}));

		new Setting(el).setName("Look").setHeading();
		choose("theme", THEMES, "Theme");
		choose("transition", TRANSITIONS, "Transition");
		choose("ratio", RATIOS, "Slide shape", "“Fit the screen” also gives you upright slides on an upright phone. Exports then use 16:9.");
		choose("align", { center: "Centre", top: "Top" }, "Vertical position");
		toggle("motion", "Motion", "Content moves in, and theme backgrounds are animated.");
		toggle("steps", "Show lists one item at a time", "When this is off, you can still do it for single items by writing + in place of -.");
		toggle("speech", "Speech mode", "Plain paragraphs are what you say: they become notes. Headings, lists and media are what people see. Indent a paragraph with a tab to show it.");
		toggle("numbers", "Slide numbers");
		toggle("progress", "Progress bar");
		toggle("tools", "Presenter tools", "Adds the pen, pointer, notes and timer to the controls. Their keys always work.");
		new Setting(el).setName("Footer").addText((t) => t.setPlaceholder("None").setValue(s.footer).onChange((v) => { s.footer = v; save(); }));

		new Setting(el).setName("Video and Manim").setHeading();
		toggle("autoplay", "Play videos when their slide opens");
		toggle("autoplayManim", "Play Manim scenes when their slide opens", "This runs the Python code in the note with access to your vault. Leave it off if you present notes from other people.");

		new Setting(el).setName("Export").setHeading();
		new Setting(el).setName("Folder").setDesc("Leave empty to save next to the note.").addText((t) => t.setValue(s.folder).onChange((v) => { s.folder = v.trim(); save(); }));
		new Setting(el).setName("Wait for diagrams").setDesc("Seconds to wait for TikZ and other diagrams, and for each Manim scene.")
			.addSlider((x) => x.setLimits(10, 300, 10).setValue(s.waitSeconds).setDynamicTooltip().onChange((v) => { s.waitSeconds = v; save(); }));
	}
}
