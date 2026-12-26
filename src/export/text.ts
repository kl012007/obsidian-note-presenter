import { PageDoc } from "./page";
import { LinkItem, TextItem } from "./pdf";
import { boxOf } from "./raster";

/** Where each word and link is on a slide, for the invisible text layer of a PDF. */
export function textOf(p: PageDoc, sheet: HTMLElement): { text: TextItem[]; links: LinkItem[] } {
	const text: TextItem[] = [], links: LinkItem[] = [], range = p.doc.createRange();
	const walker = p.doc.createTreeWalker(sheet, NodeFilter.SHOW_TEXT);
	let node: Node | null;
	while ((node = walker.nextNode())) {
		const s = node.nodeValue || "", par = node.parentElement;
		if (!s.trim() || !par || par.closest("style, script, title, desc, mjx-container") || p.win.getComputedStyle(par).visibility === "hidden") continue;
		for (const m of s.matchAll(/\S+/g)) {
			let a = m.index!;
			const end = a + m[0].length;
			// A long word can wrap; split it where the line changes.
			while (a < end) {
				range.setStart(node, a);
				range.setEnd(node, end);
				let b = end;
				if (range.getClientRects().length > 1) {
					range.setEnd(node, (b = a + 1));
					const y = range.getBoundingClientRect().top;
					for (; b < end; b++) {
						range.setStart(node, b);
						range.setEnd(node, b + 1);
						if (Math.abs(range.getBoundingClientRect().top - y) > 3) break;
					}
					range.setStart(node, a);
					range.setEnd(node, b);
				}
				const r = boxOf(sheet, range), space = b === end && /\s/.test(s[end] || (node.nextSibling ? "" : " "));
				if (r.w > 0) text.push({ text: s.slice(a, b) + (space ? " " : ""), x: r.x, y: r.y, w: r.w * (space ? (b - a + 1) / (b - a) : 1), h: r.h });
				a = b;
			}
		}
	}
	const o = sheet.getBoundingClientRect();
	sheet.querySelectorAll<HTMLAnchorElement>("a[href]").forEach((a) => {
		const url = a.getAttribute("href") || "";
		if (/^(https?|mailto|tel):/i.test(url)) for (const r of Array.from(a.getClientRects())) links.push({ x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height, url });
	});
	return { text, links };
}
