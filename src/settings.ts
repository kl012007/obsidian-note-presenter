import { App, PluginSettingTab, Setting, parseYaml } from "obsidian";
import type NotePresenterPlugin from "./main";
import { Slide, SlideProps, frontmatterLines, parseSlides } from "./parse";

export const THEMES = { auto: "My Obsidian theme", light: "Light", dark: "Dark", paper: "Paper", chalk: "Chalkboard", aurora: "Aurora", neon: "Neon", poster: "Poster" };
export const LIGHT: string[] = ["light", "paper"];
export const TRANSITIONS = { none: "None", fade: "Fade", slide: "Slide", zoom: "Zoom", flip: "Flip", morph: "Morph" };
export const RATIOS = { auto: "Fit the screen", "16:9": "16:9", "16:10": "16:10", "4:3": "4:3", "1:1": "1:1", "9:16": "9:16" };
/** What a pencil does during a presentation. */
export const PENCIL = { fade: "Draws, and fades", slide: "Draws, and stays until the next slide", off: "Doesn’t draw" } as const;
/** Whether the remote shows the slide. */
export const REMOTE_PICTURE = { auto: "A new one for every slide", tap: "Only when I tap it", off: "None" };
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
	/** Seconds that a morph takes. */
	time: number;
	/** Allows layout=spotlight. A note can't turn it on. */
	spotlight: boolean;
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
	/** Not part of Look on purpose: a note must not be able to run its own code. */
	autoplayManim: boolean;
	pencil: keyof typeof PENCIL;
	/** Seconds that each bit of what the pencil draws stays. */
	pencilTime: number;
	/** Counts on the device that has the remote. */
	remotePicture: keyof typeof REMOTE_PICTURE;
	folder: string;
	waitSeconds: number;
	export: ExportOptions;
}

export const DEFAULTS: Settings = {
	theme: "auto", transition: "fade", ratio: "auto", align: "center", motion: false, steps: false, speech: false, numbers: false, progress: false, footer: "", tools: false, autoplay: false, time: 1.2, spotlight: false, autoplayManim: false, pencil: "fade", pencilTime: 4, remotePicture: "auto", folder: "Exports", waitSeconds: 60,
	export: { format: "pptx", editable: true, handout: false, manim: "picture", scale: 1.5 },
};

export function loadSettings(data: Partial<Settings> | null): Settings {
	const s: Settings = { ...DEFAULTS, ...data, export: { ...DEFAULTS.export, ...data?.export } };
	// 2.1.0 kept the seconds in here.
	if (+s.pencil > 0) { s.pencilTime = +s.pencil; s.pencil = "fade"; }
	return s;
}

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
	const time = parseFloat(String(props.time ?? ""));
	if (time > 0) out.time = Math.min(10, Math.max(0.2, time));
	if (props.footer !== undefined && props.footer !== null) out.footer = String(props.footer);
	// Light on dark, or the other way round, to make one slide stand out.
	if (isTrue(props.invert)) out.theme = (out.theme === "auto" ? document.body.hasClass("theme-dark") : !LIGHT.includes(out.theme)) ? "light" : "dark";
	return out;
}

/** The slide-* properties of a note, without that prefix. */
function noteProps(note: string): Record<string, unknown> {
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
	return props;
}

/** The look of a note: the settings, then its slide-* properties. */
export const noteLook = (settings: Settings, note: string): Look => applyLook(settings, noteProps(note));

/** The slides of a note. Settings that normally belong to one slide can be given to all of them in the properties. */
export function readSlides(note: string, look: Look): Slide[] {
	const all = noteProps(note), defaults: SlideProps = {};
	for (const k of ["layout", "bg", "dim", "band", "tint", "bars", "class", "transition"]) {
		const v = [all[k]].flat(3)[0];
		if (v !== undefined && v !== null) defaults[k] = v === true ? true : String(v);
	}
	return parseSlides(note, look.speech, defaults, look.spotlight);
}

export const slideLook = (look: Look, props: SlideProps): Look => applyLook(look, props);

export class PresenterSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: NotePresenterPlugin) { super(app, plugin); }

	display() {
		const el = this.containerEl, s = this.plugin.settings;
		el.empty();
		const save = () => { void this.plugin.saveSettings(); };
		type Flag = "motion" | "steps" | "speech" | "numbers" | "progress" | "tools" | "autoplay" | "autoplayManim" | "spotlight";
		const toggle = (key: Flag, name: string, desc = "") =>
			new Setting(el).setName(name).setDesc(desc).addToggle((t) => t.setValue(s[key]).onChange((v) => { s[key] = v; save(); }));
		const choose = <K extends "theme" | "transition" | "ratio" | "align">(key: K, options: Record<string, string>, name: string, desc = "") =>
			new Setting(el).setName(name).setDesc(desc).addDropdown((d) => d.addOptions(options).setValue(s[key]).onChange((v) => { s[key] = v as Settings[K]; save(); }));

		new Setting(el).setName("Look").setHeading();
		choose("theme", THEMES, "Theme");
		choose("transition", TRANSITIONS, "Transition", "“Morph” moves pictures and text from their place on one slide to their place on the next.");
		new Setting(el).setName("Morph time").setDesc("Seconds that a morph takes.")
			.addSlider((x) => x.setLimits(0.4, 3, 0.1).setValue(s.time).setDynamicTooltip().onChange((v) => { s.time = v; save(); }));
		choose("ratio", RATIOS, "Slide shape", "“Fit the screen” also gives you upright slides on an upright phone. Exports then use 16:9.");
		choose("align", { center: "Centre", top: "Top" }, "Vertical position");
		toggle("motion", "Motion", "Content moves in, and theme backgrounds are animated.");
		toggle("steps", "Show lists one item at a time", "When this is off, you can still do it for single items by writing + in place of -.");
		toggle("speech", "Speech mode", "Plain paragraphs are what you say: they become notes. Headings, lists and media are what people see. Indent a paragraph with a tab to show it.");
		toggle("numbers", "Slide numbers");
		toggle("progress", "Progress bar");
		toggle("tools", "Presenter tools", "Adds the pen, pointer, notes and timer to the controls. Their keys always work.");
		new Setting(el).setName("Apple Pencil").setDesc("Draw straight on a slide to show something. Other pens for touch screens work too. Fingers still change the slide.")
			.addDropdown((d) => d.addOptions(PENCIL).setValue(s.pencil).onChange((v) => { s.pencil = v as Settings["pencil"]; save(); }));
		new Setting(el).setName("Pencil fade time").setDesc("About how many seconds each bit of a pencil line stays. It fades slowly at the end.")
			.addSlider((x) => x.setLimits(1, 20, 0.5).setValue(s.pencilTime).setDynamicTooltip().onChange((v) => { s.pencilTime = v; save(); }));
		new Setting(el).setName("Footer").addText((t) => t.setPlaceholder("None").setValue(s.footer).onChange((v) => { s.footer = v; save(); }));

		new Setting(el).setName("Remote").setHeading();
		new Setting(el).setName("Picture of the slide").setDesc("Shows a small picture of the presentation on the remote. Set this on the device that you use as the remote.")
			.addDropdown((d) => d.addOptions(REMOTE_PICTURE).setValue(s.remotePicture).onChange((v) => { s.remotePicture = v as Settings["remotePicture"]; save(); }));

		new Setting(el).setName("Video and Manim").setHeading();
		toggle("autoplay", "Play videos when their slide opens");
		toggle("autoplayManim", "Play Manim scenes when their slide opens", "This runs the Python code in the note with access to your vault. Leave it off if you present notes from other people.");

		new Setting(el).setName("Experimental").setHeading();
		toggle("spotlight", "Spotlight layout", "Allows “layout=spotlight”: one large picture in the middle, and the pictures of the other slides in a row. It may still change.");

		new Setting(el).setName("Export").setHeading();
		new Setting(el).setName("Folder").setDesc("Leave empty to save next to the note.").addText((t) => t.setValue(s.folder).onChange((v) => { s.folder = v.trim(); save(); }));
		new Setting(el).setName("Wait for diagrams").setDesc("Seconds to wait for TikZ and other diagrams, and for each Manim scene.")
			.addSlider((x) => x.setLimits(10, 300, 10).setValue(s.waitSeconds).setDynamicTooltip().onChange((v) => { s.waitSeconds = v; save(); }));
	}
}
