import { App, TFile } from "obsidian";

const VIDEO_URL = /\.(mp4|m4v|webm|mov|ogv)(?:[?#]|$)/i;
export const isVideo = (s: string) => VIDEO_URL.test(s);

/** Turns [[file]], a path or a URL into something that can be shown. */
export function resolveMedia(app: App, link: string, from: string): string {
	const path = link.replace(/^!?\[\[|\]\]$/g, "").split("|")[0].trim();
	if (/^(https?|data|app|capacitor|file):/i.test(path)) return path;
	let plain = path;
	try { plain = decodeURI(path); } catch { /* A % that is part of the name. */ }
	const f = app.metadataCache.getFirstLinkpathDest(path, from) || app.metadataCache.getFirstLinkpathDest(plain, from);
	return f instanceof TFile ? app.vault.getResourcePath(f) : "";
}

const solid = new Map<string, Promise<boolean | null>>();
/** Whether a picture fills its whole box, or null if that can't be found out. The morph treats photos and cut-out figures differently. */
export function isSolid(url: string): Promise<boolean | null> {
	let p = solid.get(url);
	if (!p) solid.set(url, (p = look(url).catch(() => null)));
	return p;
}

async function look(url: string): Promise<boolean | null> {
	if (/^data:image\/jpeg|\.(jpe?g|heic)([?#]|$)/i.test(url)) return true;
	// Pictures from other sites may not be read.
	if (/^https?:\/\/(?!localhost[:/])/i.test(url)) return null;
	const bitmap = await createImageBitmap(await (await fetch(url)).blob(), { resizeWidth: 24, resizeHeight: 24 });
	const c = createEl("canvas", { attr: { width: 24, height: 24 } }), x = c.getContext("2d", { willReadFrequently: true })!;
	x.drawImage(bitmap, 0, 0);
	bitmap.close();
	const d = x.getImageData(0, 0, 24, 24).data;
	let clear = 0;
	for (let i = 3; i < d.length; i += 4) if (d[i] < 200) clear++;
	// Rounded corners are still a photo.
	return clear < 24 * 24 * 0.04;
}
