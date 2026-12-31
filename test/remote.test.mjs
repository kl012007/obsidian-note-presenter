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

globalThis.window ??= globalThis;

/** A device that is presenting, with LAN Link connected to the given devices. The first is the chosen one. */
function presenter(names, { old = false, own = false } = {}) {
	const sent = [], full = [], shots = [], on = {};
	let peers = names.map((id) => ({ id, name: id }));
	const channel = {
		send(data, to) {
			assert.ok(peers.length, "not connected");
			sent.push([old ? peers[0].id : to ?? peers[0].id, data.t]);
			full.push(data);
		},
		onMessage: (cb) => (on.message = cb, () => {}),
		onStatus: (cb) => (on.status = cb, cb(peers.length > 0, peers[0]?.name ?? null), () => {}),
		...(old ? {} : { onPeers: (cb) => (on.peers = cb, cb(peers), () => {}) }),
	};
	const opened = [];
	if (own) Object.defineProperty(channel, "peers", { get: () => peers });
	// Since LAN Link 1.1.0, api.peers has only the devices that every plugin may use.
	const api = { channel: () => channel, open: () => opened.push("open"), ...(own ? { connect: (id) => opened.push(id) } : {}), ...(old ? {} : { get peers() { return own ? [] : peers; } }) };
	const deck = { index: 0, slides: [{ title: "A", notes: "hello" }], current: { step: 0, steps: [] } };
	const remote = new Remote({
		app: { workspace: { onLayoutReady: (f) => f(), on() {} }, plugins: { plugins: { "lan-link": { api } } } },
		manifest: { id: "note-presenter" }, registerEvent() {}, register() {}, settings: { remotePicture: "auto" },
		show: { deck, started: Date.now(), picture: () => new Promise((done) => shots.push((data = "data:image/jpeg;base64,AAAA") => done({ data, done: true }))) },
	});
	return {
		remote, sent, full, shots, deck, opened,
		take: () => sent.splice(0),
		get: (from, t, more) => on.message({ t, ...more }, old ? undefined : { id: from, name: from }),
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

const tick = () => new Promise((r) => setTimeout(r, 0));

test("only a remote that asks gets pictures, one for every slide", async () => {
	const p = presenter(["phone", "tablet"]);
	p.get("phone", "join", { picture: "auto" });
	p.get("tablet", "join", { picture: "tap" });
	assert.equal(p.shots.length, 1);
	p.shots[0]();
	await tick();
	assert.deepEqual(p.take().filter(([, t]) => t === "picture"), [["phone", "picture"]]);
	p.deck.index = 1;
	p.remote.changed();
	p.shots[1]();
	await tick();
	assert.deepEqual(p.take().filter(([, t]) => t === "picture"), [["phone", "picture"]]);
	assert.equal(p.full.filter((m) => m.t === "picture").pop().index, 1);
	p.get("tablet", "shot");
	p.shots[2]();
	await tick();
	assert.deepEqual(p.take(), [["tablet", "picture"]]);
	p.get("stranger", "shot");
	assert.equal(p.shots.length, 3);
});

test("a picture of a slide that is already gone is not sent", async () => {
	const p = presenter(["phone"]);
	p.get("phone", "join", { picture: "auto" });
	p.deck.index = 1;
	p.remote.changed();
	assert.equal(p.shots.length, 1, "one at a time");
	p.shots[0]("old");
	await tick();
	assert.equal(p.full.some((m) => m.t === "picture"), false);
	p.shots[1]("new");
	await tick();
	const sent = p.full.filter((m) => m.t === "picture");
	assert.deepEqual(sent.map((m) => [m.index, m.data]), [[1, "new"]]);
	p.get("phone", "leave");
	p.remote.changed();
	assert.equal(p.shots.length, 2);
});

test("it connects a device for itself, or opens an older LAN Link", () => {
	const p = presenter([], { own: true }), before = presenter([]);
	p.remote.connect();
	before.remote.connect();
	assert.deepEqual([p.opened, before.opened], [["note-presenter"], ["open"]]);
});

test("leaving tells the devices that it may use", () => {
	const p = presenter(["A", "B"], { own: true });
	p.remote.leave();
	assert.deepEqual(p.take(), [["A", "leave"], ["B", "leave"]]);
});
