import { App, Platform, TFile } from "obsidian";
import type { Deck } from "./deck";
import { bodyClass, buildPageDoc, pending } from "./export/page";
import { drawSheet, freeCanvas } from "./export/raster";
import { Snapshots } from "./export/snapshot";
import { bufToBase64, sleep } from "./util";

const WIDTH = 480;
/** LAN Link takes 60 KB at a time, and there has to be room for the rest of the message. */
export const PICTURE_MAX = 56_000;
export const PICTURE = "data:image/jpeg;base64,";

/** Small pictures of what the audience sees, for the remote. */
export class Pictures {
	private shots: Snapshots;

	/** `busy` says whether someone is pointing or drawing right now, which a picture could hold up. */
	constructor(app: App, file: TFile, private deck: Deck, private busy: () => boolean) {
		this.shots = new Snapshots(app, file, new Map(), () => {}, { set() {}, check() {}, skippable: () => false }, true);
	}

	/** Waits until nothing moves. `done` is false if something, such as a diagram, was still missing. */
	async take(blank: () => boolean): Promise<{ data: string; done: boolean }> {
		const done = await this.still();
		return { data: await screen() ?? await this.draw(blank()), done };
	}

	private async still(): Promise<boolean> {
		// Transitions start on the next frame.
		await sleep(60);
		// The show itself fades when the screen is made black. Its controls and pointer may move.
		const { stage, host } = this.deck, show = host.closest(".np-show") || host;
		const counts = (a: Animation) => { const e = a.effect as KeyframeEffect | null; return !!e?.target && (e.target === show || stage.contains(e.target)) && e.getComputedTiming().endTime !== Infinity; };
		for (const end = Date.now() + 4000; ;) {
			const el = this.deck.current?.el;
			const moves = !el?.isConnected || this.busy() || show.getAnimations({ subtree: true }).some((a) => a.playState === "running" && counts(a));
			if (!moves && !pending(el)) return true;
			if (Date.now() > end) return false;
			await sleep(60);
		}
	}

	/** Phones and tablets have no way to take a screenshot, so the slide is drawn again, as in an export. */
	private async draw(blank: boolean): Promise<string> {
		const { stage, current } = this.deck, w = stage.offsetWidth, h = stage.offsetHeight;
		if (!current || !w || !h) return "";
		if (blank) return jpeg(createEl("canvas", { attr: { width: WIDTH, height: Math.round((WIDTH * h) / w) } }));
		const root = createDiv({ cls: "np-root np-doc" }), sheet = root.createDiv({ cls: "np-sheet" });
		sheet.style.width = w + "px";
		sheet.style.height = h + "px";
		sheet.appendChild(await this.shots.take(current.el));
		const p = await buildPageDoc(root, w, h, bodyClass(), document.body.getAttribute("style") || "");
		try {
			const c = await drawSheet(p, p.sheets[0], WIDTH / Math.max(w, h * 0.75));
			const pen = stage.querySelector<HTMLCanvasElement>(".np-pen:not(.is-empty)");
			if (pen?.width) c.getContext("2d")?.drawImage(pen, 0, 0, c.width, c.height);
			return jpeg(c);
		} finally { p.destroy(); }
	}
}

/** A real screenshot, which only the desktop app can take. */
async function screen(): Promise<string | null> {
	if (!Platform.isDesktopApp) return null;
	interface Shot { isEmpty(): boolean; resize(o: { width: number }): Shot; toJPEG(q: number): Uint8Array }
	const electron = (window as unknown as { electron?: { remote?: { getCurrentWebContents(): { capturePage(): Promise<Shot> } } } }).electron;
	try {
		const shot = await electron?.remote?.getCurrentWebContents().capturePage();
		if (!shot || shot.isEmpty()) return null;
		for (const [width, q] of [[WIDTH, 72], [WIDTH, 50], [320, 50]]) {
			const data = PICTURE + bufToBase64(new Uint8Array(shot.resize({ width }).toJPEG(q)));
			if (data.length <= PICTURE_MAX) return data;
		}
	} catch { /* Then it is drawn. */ }
	return null;
}

function jpeg(c: HTMLCanvasElement): string {
	try {
		for (const [k, q] of [[1, 0.72], [1, 0.5], [0.66, 0.5], [0.4, 0.4]]) {
			const out = createEl("canvas", { attr: { width: Math.round(c.width * k), height: Math.round(c.height * k) } }), x = out.getContext("2d");
			if (!x) break;
			x.fillStyle = "#000";
			x.fillRect(0, 0, out.width, out.height);
			x.drawImage(c, 0, 0, out.width, out.height);
			const data = out.toDataURL("image/jpeg", q);
			freeCanvas(out);
			if (data.startsWith(PICTURE) && data.length <= PICTURE_MAX) return data;
		}
		return "";
	} finally { freeCanvas(c); }
}
