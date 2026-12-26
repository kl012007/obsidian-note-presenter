/** Draws the pencil's lines with WebGL, where overlapping pieces can take the strongest value in place of adding up. Without WebGL there is no halo. */

const VERT = `#version 300 es
in vec2 corner; in vec4 a; in vec4 b;
uniform vec2 size; uniform float halo;
out vec2 at; flat out vec4 p; flat out vec4 q;
void main() {
	vec2 way = b.xy - a.xy; float l = length(way);
	vec2 u = l > 0.0 ? way / l : vec2(1.0, 0.0), n = vec2(-u.y, u.x);
	float r = max(a.z, b.z) + halo + 1.0;
	at = mix(a.xy - u * r, b.xy + u * r, corner.x) + n * r * corner.y;
	p = a; q = b;
	gl_Position = vec4(at / size * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`;
const FRAG = `#version 300 es
precision highp float;
in vec2 at; flat in vec4 p; flat in vec4 q;
uniform float now, fade, halo, strength, scale; uniform vec3 color;
out vec4 result;
void main() {
	vec2 way = q.xy - p.xy; float l = dot(way, way);
	float h = l > 0.0 ? clamp(dot(at - p.xy, way) / l, 0.0, 1.0) : 1.0;
	float out_ = distance(at, p.xy + way * h) - mix(p.z, q.z, h);
	float glow = clamp(1.0 - out_ / halo, 0.0, 1.0);
	float alpha = max(clamp(0.5 - out_ * scale, 0.0, 1.0), glow * glow * strength);
	alpha *= smoothstep(0.0, 1.0, (mix(p.w, q.w, h) - now) / fade);
	result = vec4(color * alpha, alpha);
}`;

/** x, y, half the width, and the second at which it is gone. */
export type Dot = [number, number, number, number];
const SIZE = 8, START = 512;

export class Glow {
	private gl: WebGL2RenderingContext | null;
	private flat: CanvasRenderingContext2D | null = null;
	private at: Record<string, WebGLUniformLocation | null> = {};
	private data = new Float32Array(START * SIZE);
	/** The pieces from `first` to `end` are still there, oldest first. */
	private first = 0;
	private end = 0;
	private sent = 0;

	constructor(private canvas: HTMLCanvasElement, private color: number[], private halo: number, private strength: number) {
		this.gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false });
		if (!this.gl) { this.flat = canvas.getContext("2d"); return; }
		// Phones and tablets take it away when the app is in the background.
		canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
		canvas.addEventListener("webglcontextrestored", () => this.setup());
		this.setup();
	}

	get ready() { return !!this.flat || (!!this.gl && !this.gl.isContextLost()); }
	get empty() { return this.first === this.end; }
	/** When the oldest piece starts being gone. */
	get next() { return this.empty ? Infinity : this.data[this.first * SIZE + 3]; }

	private setup() {
		const gl = this.gl;
		if (!gl || gl.isContextLost()) return;
		const program = gl.createProgram();
		for (const [type, code] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
			const s = gl.createShader(type);
			if (!s || !program) return;
			gl.shaderSource(s, code);
			gl.compileShader(s);
			gl.attachShader(program, s);
		}
		if (!program) return;
		["corner", "a", "b"].forEach((name, i) => gl.bindAttribLocation(program, i, name));
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.error("Note Presenter", gl.getProgramInfoLog(program)); this.gl = null; return; }
		gl.useProgram(program);
		for (const name of ["size", "now", "fade", "halo", "strength", "scale", "color"]) this.at[name] = gl.getUniformLocation(program, name);
		gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 1, -1, 0, 1, 1, 1]), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
		gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
		for (const i of [1, 2]) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); }
		gl.enable(gl.BLEND);
		gl.blendEquation(gl.MAX);
		gl.uniform3fv(this.at.color, this.color);
		gl.uniform1f(this.at.halo, this.halo);
		gl.uniform1f(this.at.strength, this.strength);
		this.sent = -1;
	}

	add(a: Dot, b: Dot) {
		if (this.end * SIZE === this.data.length) {
			const live = this.data.subarray(this.first * SIZE, this.end * SIZE), n = this.end - this.first;
			if (n * 2 * SIZE > this.data.length) { const more = new Float32Array(this.data.length * 2); more.set(live); this.data = more; } else this.data.copyWithin(0, this.first * SIZE, this.end * SIZE);
			this.first = 0;
			this.end = n;
			this.sent = -1;
		}
		this.data.set(a, this.end * SIZE);
		this.data.set(b, this.end * SIZE + 4);
		this.end++;
	}

	clear() { this.first = this.end = 0; this.sent = Math.min(this.sent, 0); }

	/** Forgets what is gone, and draws the rest. */
	draw(now: number, fade: number) {
		while (this.first < this.end && this.data[this.first * SIZE + 7] <= now) this.first++;
		if (this.empty) this.clear();
		const gl = this.gl, c = this.canvas, w = c.clientWidth, h = c.clientHeight;
		if (!this.ready || !w) return;
		const k = Math.min(2, window.devicePixelRatio || 1), cw = Math.round(w * k), ch = Math.round(h * k);
		if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
		if (this.flat) this.plain(this.flat, k, now, fade);
		if (!gl) return;
		gl.viewport(0, 0, cw, ch);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
		if (this.empty) return;
		if (this.sent < 0) { gl.bufferData(gl.ARRAY_BUFFER, this.data, gl.DYNAMIC_DRAW); this.sent = this.end; }
		if (this.sent < this.end) { gl.bufferSubData(gl.ARRAY_BUFFER, this.sent * SIZE * 4, this.data, this.sent * SIZE, (this.end - this.sent) * SIZE); this.sent = this.end; }
		gl.vertexAttribPointer(1, 4, gl.FLOAT, false, SIZE * 4, this.first * SIZE * 4);
		gl.vertexAttribPointer(2, 4, gl.FLOAT, false, SIZE * 4, this.first * SIZE * 4 + 16);
		gl.uniform2f(this.at.size, w, h);
		gl.uniform1f(this.at.scale, k);
		gl.uniform1f(this.at.now, now);
		gl.uniform1f(this.at.fade, fade);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.end - this.first);
	}

	private plain(x: CanvasRenderingContext2D, k: number, now: number, fade: number) {
		x.setTransform(k, 0, 0, k, 0, 0);
		x.clearRect(0, 0, this.canvas.width, this.canvas.height);
		x.strokeStyle = `rgb(${this.color.map((v) => Math.round(v * 255)).join()})`;
		x.lineCap = "round";
		for (let i = this.first; i < this.end; i++) {
			const [ax, ay, , , bx, by, r, end] = this.data.subarray(i * SIZE, (i + 1) * SIZE), t = Math.max(0, Math.min(1, (end - now) / fade));
			x.lineWidth = r * 2;
			x.beginPath();
			x.moveTo(ax, ay);
			x.lineTo(bx + (ax === bx ? 0.01 : 0), by);
			// It makes room for itself first, so nothing gets darker where pieces overlap.
			if (t < 1) { x.globalCompositeOperation = "destination-out"; x.stroke(); x.globalCompositeOperation = "lighter"; }
			x.globalAlpha = t * t * (3 - 2 * t);
			x.stroke();
			x.globalAlpha = 1;
			x.globalCompositeOperation = "source-over";
		}
	}

	/** There can only be a few of these at a time, so it is given back. */
	close() { const gl = this.gl; this.gl = null; gl?.getExtension("WEBGL_lose_context")?.loseContext(); }
}
