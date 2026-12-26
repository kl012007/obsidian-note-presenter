import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH, canEncodeVideo } from "mediabunny";
import { Progress, nextFrame, sleep } from "../util";

/**
 * Manim Live (https://github.com/kl012007/obsidian-manim-live) draws a scene only after a tap on Play.
 * This presses its button and keeps the last picture, or all of them as a video. It depends on its class names.
 */
export interface Take { picture: HTMLCanvasElement; video?: ArrayBuffer }

const W = 160, H = 90;
/** How long an interactive scene must hold still. It never ends, because it waits for the audience. */
const STILL_MS = 1000;

/** Shrinks the canvas to see how much is drawn on it, and whether it changed. */
function look(canvas: HTMLCanvasElement, small: CanvasRenderingContext2D): { drawn: number; print: number } {
	small.clearRect(0, 0, W, H);
	small.drawImage(canvas, 0, 0, W, H);
	const d = small.getImageData(0, 0, W, H).data;
	let drawn = 0, print = 0;
	for (let i = 0; i < d.length; i += 4) {
		// Whatever differs from the corner is not background.
		const diff = Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) + Math.abs(d[i + 2] - d[2]) + Math.abs(d[i + 3] - d[3]);
		if (diff > 24) drawn += diff;
		print = (Math.imul(print, 31) + d[i] + d[i + 1] * 3 + d[i + 2] * 7 + d[i + 3] * 11) | 0;
	}
	return { drawn, print };
}

/** Plays one scene. It must be on screen, because Manim Live stops scenes that are not. */
export async function filmScene(el: HTMLElement, video: boolean, maxMs: number, label: string, progress: Progress, warn: (s: string) => void): Promise<Take | null> {
	const stage = el.querySelector<HTMLElement>(".manim-live-stage"), canvas = stage?.querySelector("canvas");
	const button = el.querySelector<HTMLButtonElement>(".manim-live-button"), status = el.querySelector(".manim-live-status");
	const small = createEl("canvas", { attr: { width: W, height: H } }).getContext("2d", { willReadFrequently: true });
	if (!stage || !canvas || !button || !status || !small) { warn("A Manim scene could not be played. Update Note Presenter and Manim Live."); return null; }
	// The status is only filled in while a scene runs. It says Loading… and Preparing… before the first frame.
	const running = () => !!status.textContent, waiting = () => /…$/.test(status.textContent || "");
	const background = getComputedStyle(stage).backgroundColor;
	const copyTo = (to: HTMLCanvasElement) => {
		// Video needs even sizes.
		const w = canvas.width & ~1, h = canvas.height & ~1;
		if (to.width !== w || to.height !== h) { to.width = w; to.height = h; }
		const c = to.getContext("2d")!;
		// The picture can be see-through, with the background coming from the page.
		c.fillStyle = background;
		c.fillRect(0, 0, w, h);
		c.drawImage(canvas, 0, 0);
	};
	const last = createEl("canvas"), best = createEl("canvas"), frame = createEl("canvas");

	let film: { out: Output<Mp4OutputFormat, BufferTarget>; source: CanvasSource; start: number; at: number } | null = null;
	copyTo(frame);
	if (video && !(typeof VideoEncoder !== "undefined" && await canEncodeVideo("avc", { width: frame.width, height: frame.height }))) {
		warn("This device cannot make videos, so the last picture of each Manim scene was used.");
		video = false;
	}
	// Autoplay may be playing this scene already.
	if (running()) { button.click(); while (running()) await nextFrame(); }
	let now = look(canvas, small), most = 0, late = false, skipped = false;
	button.click();
	const start = Date.now();
	let changed = start;
	try {
		while (running()) {
			progress.check();
			const waited = Date.now() - start;
			if (progress.skippable(waited > 4000)) { skipped = true; break; }
			if (waited > maxMs) { late = true; break; }
			progress.set(`${label}… (${Math.round(waited / 1000)} s)`);
			await nextFrame();
			if (waiting()) continue;
			const next = look(canvas, small), moved = next.print !== now.print;
			if (moved) changed = Date.now();
			now = next;
			const interactive = stage.classList.contains("is-interactive");
			if (video && !interactive) {
				if (!film) {
					const out = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
					const source = new CanvasSource(frame, { codec: "avc", bitrate: QUALITY_HIGH });
					out.addVideoTrack(source);
					await out.start();
					film = { out, source, start: performance.now(), at: -1 };
				}
				const t = (performance.now() - film.start) / 1000;
				// Up to 30 frames a second, and at least one in a while so that pauses stay as long as they are.
				if (t - film.at >= (moved ? 1 / 32 : 0.25)) { copyTo(frame); await film.source.add(t, 1 / 30); film.at = t; }
			}
			// For a scene that fades out: the latest picture that was still about as full as the fullest one.
			if (now.drawn && now.drawn >= most * 0.9) { most = Math.max(most, now.drawn); copyTo(best); }
			if (interactive && now.drawn && Date.now() - changed > STILL_MS) break;
		}
		now = look(canvas, small);
		copyTo(last);
		if (running()) button.click();
		const error = el.querySelector<HTMLElement>(".manim-live-error"), text = error?.textContent?.trim();
		if (text) { warn(`A Manim scene has an error: ${text.split("\n")[0].slice(0, 200)}`); return null; }
		if (late) warn("A Manim scene took too long, so it was exported before it finished. You can raise “Wait for diagrams” in the settings.");
		if (skipped) warn("Some Manim scenes were not finished, because you chose not to wait.");
		if (!now.drawn && !most) warn("A Manim scene is empty.");
		let data: ArrayBuffer | undefined;
		if (film) {
			const t = (performance.now() - film.start) / 1000;
			if (t > film.at) { copyTo(frame); await film.source.add(t, 1 / 30); }
			await film.out.finalize();
			data = film.out.target.buffer || undefined;
			film = null;
		}
		// Compare with the fullest picture, because a scene can end with only a trace left.
		return { picture: now.drawn < most * 0.02 ? best : last, video: data };
	} finally {
		progress.skippable(false);
		if (running()) button.click();
		if (film) await film.out.cancel().catch(() => {});
		await sleep(0);
	}
}
