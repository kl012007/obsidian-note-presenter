import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

// The remote is built with stand-ins for the parts of Obsidian it touches.
const stub = `
	export class Modal { constructor() {} open() {} close() { this.onClose?.(); } }
	export class Notice {} export const setIcon = () => {};
	export class Component {} export class Plugin {} export class FuzzySuggestModal {} export const Platform = {}, MarkdownRenderer = {}, requestUrl = () => {};
	export class TFile {} export class MarkdownView {} export class Menu {} export class Setting {} export class PluginSettingTab {}
`;
const out = await build({
	entryPoints: ["src/remote.ts"], bundle: true, write: false, format: "esm", loader: { ".css": "text" }, logLevel: "error",
	plugins: [{
		name: "stubs", setup(b) {
			b.onResolve({ filter: /^obsidian$/ }, () => ({ path: "obsidian", namespace: "stub" }));
			b.onResolve({ filter: /\/show$/ }, () => ({ path: "show", namespace: "stub" }));
			b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: path === "show" ? "export const clock = String;" : stub }));
		},
	}],
});
const { Remote } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);

/** A device that is presenting, with LAN Link connected to the given devices. The first is the chosen one. */
function presenter(names, { old = false } = {}) {
	const sent = [], on = {};
	let peers = names.map((id) => ({ id, name: id }));
	const channel = {
		send(data, to) {
			assert.ok(peers.length, "not connected");
			sent.push([old ? peers[0].id : to ?? peers[0].id, data.t]);
		},
		onMessage: (cb) => (on.message = cb, () => {}),
		onStatus: (cb) => (on.status = cb, cb(peers.length > 0, peers[0]?.name ?? null), () => {}),
		...(old ? {} : { onPeers: (cb) => (on.peers = cb, cb(peers), () => {}) }),
	};
	const api = { channel: () => channel, open() {}, ...(old ? {} : { get peers() { return peers; } }) };
	const deck = { index: 0, slides: [{ title: "A", notes: "hello" }], current: { step: 0, steps: [] } };
	const remote = new Remote({
		app: { workspace: { onLayoutReady: (f) => f(), on() {} }, plugins: { plugins: { "lan-link": { api } } } },
		manifest: { id: "note-presenter" }, registerEvent() {}, register() {}, show: { deck, started: Date.now() },
	});
	return {
		remote, sent,
		take: () => sent.splice(0),
		get: (from, t) => on.message({ t }, old ? undefined : { id: from, name: from }),
		connect(list) { peers = list.map((id) => ({ id, name: id })); on.status(peers.length > 0, peers[0]?.name ?? null); on.peers?.(peers); },
	};
}

test("the notes go to the device that opened the remote, not the chosen one", () => {
	const p = presenter(["A", "B"]);
	p.get("B", "join");
	assert.deepEqual(p.take(), [["B", "state"]]);
	p.remote.changed();
	assert.deepEqual(p.take(), [["B", "state"]]);
});

test("two remotes both get the notes until they close", () => {
	const p = presenter(["A", "B"]);
	p.get("B", "join"); p.get("A", "join"); p.take();
	p.remote.changed();
	assert.deepEqual(p.take().sort(), [["A", "state"], ["B", "state"]]);
	p.get("A", "leave");
	p.remote.changed();
	assert.deepEqual(p.take(), [["B", "state"]]);
});

test("another device coming or going does not cut off the remote", () => {
	const p = presenter(["A", "B"]);
	p.get("B", "join"); p.take();
	p.connect(["A", "B", "C"]);
	p.remote.changed();
	assert.deepEqual(p.take(), [["B", "state"]]);
	p.connect(["A", "C"]);
	p.remote.changed();
	assert.deepEqual(p.take(), []);
});

test("a LAN Link from before 0.4.0 still works", () => {
	const p = presenter(["A"], { old: true });
	p.get("A", "join");
	assert.deepEqual(p.take(), [["A", "state"]]);
	p.connect([]);
	p.remote.changed();
	assert.deepEqual(p.take(), []);
});
