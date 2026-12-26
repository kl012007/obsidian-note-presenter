import esbuild from "esbuild";
import { resolve } from "node:path";

/** JSZip's ready-made bundle asks for Node's stream module, which Obsidian warns about on phones. */
const jszip = {
	name: "jszip-without-node",
	setup(b) {
		b.onResolve({ filter: /^jszip$/ }, () => ({ path: resolve("node_modules/jszip/lib/index.js") }));
		b.onResolve({ filter: /^(readable-)?stream$/ }, (a) => ({ path: a.path, namespace: "empty" }));
		b.onLoad({ filter: /.*/, namespace: "empty" }, () => ({ contents: "module.exports = {};" }));
	},
};
const watch = process.argv.includes("--watch");
const ctx = await esbuild.context({
	entryPoints: ["src/main.ts"], bundle: true, outfile: "main.js", platform: "browser",
	external: ["obsidian"], format: "cjs", target: "es2020", minify: !watch, logLevel: "info", legalComments: "none", plugins: [jszip],
});
if (watch) await ctx.watch(); else { await ctx.rebuild(); await ctx.dispose(); }
