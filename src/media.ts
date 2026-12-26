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
