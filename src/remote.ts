import { Modal, Notice, setIcon } from "obsidian";
import type NotePresenterPlugin from "./main";
import { clock } from "./show";

/** The same as in picture.ts, which is not needed on the device that has the remote. */
const PICTURE = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]{1,60000}$/;
/** How often a slide that is still being drawn, such as one with TikZ, is tried again. */
const TRIES = 5;

/** The part of LAN Link's API that is used here. See github.com/kl012007/obsidian-lan-link. */
interface Peer { readonly id: string; readonly name: string }
interface LanChannel {
	/** The devices that this plugin may use. Since LAN Link 1.1.0, others are not in here, and api.peers has only those that every plugin may use. */
	readonly peers?: Peer[];
	/** Goes to the device with the id `to`, or else to the one chosen in LAN Link. */
	send(data: unknown, to?: string): void;
	onMessage(cb: (data: unknown, from?: Peer) => void): () => void;
	/** This, `to` and `from` came with LAN Link 0.4.0. Before that there was only ever one other device. */
	onPeers?(cb: (peers: Peer[]) => void): () => void;
	onStatus(cb: (connected: boolean, peer: string | null) => void): () => void;
}
interface LanApi { readonly connected: boolean; readonly peerName: string | null; readonly peers?: Peer[]; open(): void; /** Since 1.1.0. */ connect?(id: string): void; channel(id: string): LanChannel }

/** What the presenting device tells the remote. */
interface State { t: "state"; on: boolean; index: number; count: number; step: number; steps: number; notes: string; next: string; ms: number }

const num = (v: unknown, max: number) => typeof v === "number" && isFinite(v) ? Math.max(-max, Math.min(max, v)) : 0;
const text = (v: unknown) => typeof v === "string" ? v.slice(0, 15000) : "";

/** Links the presenting device and the one that controls it. Both run this; which is which depends on who opens the remote. */
export class Remote {
	private api: LanApi | null = null;
	private channel: LanChannel | null = null;
	private off: (() => void)[] = [];
	/** The devices that have their remote open, so they get the notes. Undefined is the only device an old LAN Link has. */
	private watchers = new Set<string | undefined>();
	/** Those of them that want a picture of every slide, and those that are waiting for one right now. */
	private viewers = new Set<string | undefined>();
	private waiting = new Set<string | undefined>();
	private busy = false;
	private tries = 0;
	private retry = 0;
	private wanted = false;
	private pad: Pad | null = null;
	connected = false;
	peer = "";

	constructor(private plugin: NotePresenterPlugin) {
		const { workspace } = plugin.app;
		workspace.onLayoutReady(() => this.attach());
		plugin.registerEvent(workspace.on("lan-link:ready" as "quit", () => this.attach()));
		plugin.register(() => { this.pad?.close(); this.detach(); });
	}

	private detach() { this.off.forEach((f) => f()); this.off = []; this.api = this.channel = null; this.connected = false; this.forget(); }

	/** Stops sending to a device, or to all of them. */
	private forget(id?: { id: string | undefined }) { for (const s of [this.watchers, this.viewers, this.waiting]) if (id) s.delete(id.id); else s.clear(); }

	private attach(): LanApi | null {
		const plugins = (this.plugin.app as unknown as { plugins: { plugins: Record<string, { api?: LanApi } | undefined> } }).plugins.plugins;
		const api = plugins["lan-link"]?.api || null;
		if (api === this.api) return api;
		this.detach();
		if (!api) { this.pad?.refresh(); return null; }
		this.api = api;
		this.channel = api.channel(this.plugin.manifest.id);
		this.off = [
			this.channel.onMessage((m, from) => this.receive(m, from?.id)),
			this.channel.onStatus((on, peer) => {
				this.connected = on;
				this.peer = peer || "";
				if (!on) this.forget();
				if (on && this.pad) this.join();
				if (on && this.wanted) window.setTimeout(() => { if (this.connected && this.wanted) this.open(); }, 500);
				this.pad?.refresh();
			}),
		];
		const gone = this.channel.onPeers?.((peers) => {
			for (const id of this.watchers) if (id !== undefined && !peers.some((p) => p.id === id)) this.forget({ id });
		});
		if (gone) this.off.push(gone);
		return api;
	}

	open() {
		if (!this.attach()) { new Notice("The remote needs the LAN Link plugin on both devices. Add kl012007/obsidian-lan-link with BRAT.", 10000); return; }
		this.wanted = false;
		if (this.pad) return;
		this.pad = new Pad(this.plugin.app, this, () => { this.pad = null; this.leave(); });
		this.pad.open();
		this.join();
	}

	/** Asks the chosen device for its notes. Another one may have been chosen before, and has to stop sending its own. */
	private join() { this.leave(); this.send({ t: "join", picture: this.picture }); }

	/** Whether this device wants pictures, when it is the remote. */
	get picture() { return this.plugin.settings.remotePicture; }

	private leave() {
		const peers = this.channel?.peers ?? this.api?.peers;
		if (peers) for (const p of peers) this.send({ t: "leave" }, p.id);
		else this.send({ t: "leave" });
	}

	/** Connects a device for this plugin, and comes back when that is done. Before LAN Link 1.1.0, it is for every plugin. */
	connect() {
		this.pad?.close();
		this.wanted = true;
		const api = this.attach();
		if (api?.connect) api.connect(this.plugin.manifest.id);
		else api?.open();
	}

	send(m: object, to?: string) { if (this.connected) try { this.channel?.send(m, to); } catch { /* The connection was just lost. */ } }

	/** Called whenever the slide changes, and when a show starts or ends. */
	changed() {
		if (!this.watchers.size) return;
		const show = this.plugin.show, d = show?.deck, s = d?.slides[d.index];
		const state: State = {
			t: "state", on: !!s, index: d?.index ?? 0, count: d?.slides.length ?? 0, step: d?.current?.step ?? 0, steps: d?.current?.steps.length ?? 0,
			notes: text(s?.notes), next: text(d?.slides[d.index + 1]?.title).slice(0, 120), ms: show ? Date.now() - show.started : 0,
		};
		for (const id of this.watchers) this.send(state, id);
		window.clearTimeout(this.retry);
		this.tries = 0;
		this.shoot(this.viewers);
	}

	/** Sends a picture of the screen to these devices. If the slide changes meanwhile, they get the new one. */
	private shoot(ids: Iterable<string | undefined>) {
		for (const id of ids) this.waiting.add(id);
		if (!this.busy && this.waiting.size) void this.work();
	}

	private async work() {
		this.busy = true;
		try {
			while (this.waiting.size) {
				const show = this.plugin.show, d = show?.deck;
				if (!show || !d?.slides.length) { this.waiting.clear(); return; }
				const where = () => `${d.index} ${d.current?.step}`, at = where(), index = d.index, step = d.current?.step ?? 0;
				const { data, done } = await show.picture().catch((e) => { console.error("Note Presenter", e); return { data: "", done: true }; });
				if (this.plugin.show !== show || where() !== at) continue;
				const ids = Array.from(this.waiting);
				this.waiting.clear();
				for (const id of ids) this.send({ t: "picture", index, step, data }, id);
				if (!done && this.tries++ < TRIES) this.retry = window.setTimeout(() => this.shoot(this.viewers), 3000);
			}
		} finally { this.busy = false; }
	}

	/** The other device can send anything, so only these few things do something. */
	private receive(data: unknown, from?: string) {
		if (!data || typeof data !== "object") return;
		const m = data as Record<string, unknown>, show = this.plugin.show;
		switch (m.t) {
			case "join":
				this.forget({ id: from });
				this.watchers.add(from);
				if (m.picture === "auto") this.viewers.add(from);
				this.changed();
				break;
			case "leave": this.forget({ id: from }); break;
			case "shot": if (this.watchers.has(from)) this.shoot([from]); break;
			case "picture": this.pad?.see(num(m.index, 1e5), num(m.step, 1e5), typeof m.data === "string" && PICTURE.test(m.data) ? m.data : ""); break;
			case "move": show?.remoteMove(num(m.x, 2), num(m.y, 2)); break;
			case "tap": show?.remoteTap(); break;
			case "next": show?.key("ArrowRight"); break;
			case "prev": show?.key("ArrowLeft"); break;
			case "state":
				this.pad?.show({ t: "state", on: m.on === true, index: num(m.index, 1e5), count: num(m.count, 1e5), step: num(m.step, 1e5), steps: num(m.steps, 1e5), notes: text(m.notes), next: text(m.next), ms: num(m.ms, 1e9) });
		}
	}
}

/** The remote itself: a trackpad, two buttons, and the notes. */
class Pad extends Modal {
	private state: State | null = null;
	private root!: HTMLElement;
	private info!: HTMLElement;
	private time!: HTMLElement;
	private notes!: HTMLElement;
	private words!: HTMLElement;
	private after!: HTMLElement;
	private shot: HTMLElement | null = null;
	/** The slide and step that the picture shows. */
	private seen = "";
	private patience = 0;
	private hint!: HTMLElement;
	private link!: HTMLElement;
	private started = 0;
	private timer = 0;

	constructor(app: Modal["app"], private remote: Remote, private closed: () => void) { super(app); }

	onOpen() {
		this.containerEl.addClass("np-modal");
		const root = this.root = this.containerEl.createDiv({ cls: "np-show np-remote", attr: { "data-ignore-swipe": "true" } });
		const top = root.createDiv({ cls: "np-remote-top" });
		this.info = top.createSpan();
		this.time = top.createSpan();
		const x = top.createEl("button", { attr: { "aria-label": "Close remote" } });
		setIcon(x, "x");
		x.addEventListener("click", () => this.close());

		const pad = root.createDiv({ cls: "np-remote-pad" });
		this.hint = pad.createDiv({ cls: "np-remote-hint" });
		this.link = pad.createEl("button", { cls: "mod-cta", text: "Connect" });
		this.link.addEventListener("click", () => this.remote.connect());
		this.trackpad(pad);

		const row = root.createDiv({ cls: "np-remote-row" });
		for (const [icon, label, t] of [["chevron-left", "Previous", "prev"], ["chevron-right", "Next", "next"]]) {
			const b = row.createEl("button", { attr: { "aria-label": label } });
			setIcon(b, icon);
			// A click only comes when the finger is lifted.
			b.addEventListener("pointerdown", (e) => { e.preventDefault(); this.remote.send({ t }); });
			b.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && !e.repeat) { e.preventDefault(); this.remote.send({ t }); } });
		}
		this.notes = root.createDiv({ cls: "np-remote-notes" });
		if (this.remote.picture !== "off") {
			const b = this.shot = this.notes.createEl("button", { cls: "np-remote-shot", attr: { "aria-label": "Get a new picture of the slide" } });
			setIcon(b.createSpan(), "camera");
			b.addEventListener("click", () => {
				b.addClass("is-waiting");
				window.clearTimeout(this.patience);
				this.patience = window.setTimeout(() => b.removeClass("is-waiting"), 8000);
				this.remote.send({ t: "shot" });
			});
		}
		this.words = this.notes.createDiv();
		this.after = this.notes.createDiv({ cls: "np-remote-next" });
		this.timer = window.setInterval(() => this.tick(), 500);
		this.refresh();
	}

	onClose() { window.clearInterval(this.timer); window.clearTimeout(this.patience); this.root.remove(); this.closed(); }

	private trackpad(pad: HTMLElement) {
		let id = -1, x = 0, y = 0, at = 0, begin = 0, far = 0, speed = 0;
		pad.addEventListener("pointerdown", (e) => {
			if (id >= 0 || e.button || (e.target as HTMLElement).closest("button")) return;
			id = e.pointerId; x = e.clientX; y = e.clientY; at = begin = e.timeStamp; far = speed = 0;
			pad.setPointerCapture(id);
		});
		// The browser gives one of these for each frame, and each goes out at once.
		pad.addEventListener("pointermove", (e) => {
			if (e.pointerId !== id) return;
			const dx = e.clientX - x, dy = e.clientY - y, way = Math.hypot(dx, dy);
			if (!way) return;
			far += way;
			// Slow is precise, and fast goes far. The times between events are uneven, so the speed is evened out.
			speed += (way / Math.max(4, e.timeStamp - at) - speed) * 0.25;
			const k = Math.min(2.4, 0.7 + speed) / pad.clientWidth;
			x = e.clientX; y = e.clientY; at = e.timeStamp;
			this.remote.send({ t: "move", x: +(dx * k).toFixed(5), y: +(dy * k).toFixed(5) });
		});
		pad.addEventListener("pointerup", (e) => {
			if (e.pointerId !== id) return;
			id = -1;
			if (far < 10 && e.timeStamp - begin < 300) this.remote.send({ t: "tap" });
		});
		pad.addEventListener("pointercancel", (e) => { if (e.pointerId === id) id = -1; });
	}

	show(s: State) { this.state = s; this.started = Date.now() - s.ms; this.refresh(); }

	/** A new picture. Without one, the old one goes, because it could be of another slide. */
	see(index: number, step: number, data: string) {
		const b = this.shot;
		if (!b) return;
		window.clearTimeout(this.patience);
		b.removeClass("is-waiting");
		b.querySelector("img")?.remove();
		if (data) b.createEl("img", { attr: { src: data, alt: "", draggable: "false" } });
		this.seen = `${index} ${step}`;
		this.refresh();
	}

	refresh() {
		const { connected, peer } = this.remote, s = connected && this.state?.on ? this.state : null;
		if (!connected) this.state = null;
		this.link.toggle(!connected);
		this.hint.setText(!connected ? "Not connected" : s ? "" : `Connected to ${peer}. Start the presentation there.`);
		this.root.toggleClass("is-live", !!s);
		this.info.setText(s ? `${s.index + 1} / ${s.count}${s.steps ? ` · ${s.step} of ${s.steps}` : ""}` : "Remote");
		const notes = s ? s.notes || "No notes on this slide." : "";
		if (this.notes.dataset.slide !== String(s?.index)) this.notes.scrollTop = 0;
		this.notes.dataset.slide = String(s?.index);
		this.words.setText(notes);
		this.after.setText(s?.next ? `Next: ${s.next}` : "");
		this.shot?.toggle(!!s);
		// It is of an earlier slide until the new one comes.
		this.shot?.toggleClass("is-old", !!s && this.seen !== `${s.index} ${s.step}`);
		this.tick();
	}

	private tick() { this.time.setText(this.state?.on ? clock(Date.now() - this.started) : ""); }
}
