import assert from "node:assert/strict";
import { test } from "node:test";
import { arrange, parseProps, parseSlides, slideAt, takeSpeech } from "../src/parse.ts";

const mds = (s) => parseSlides(s).map((x) => x.md);

test("splits on --- and skips properties and empty slides", () => {
	assert.deepEqual(mds("---\ntitle: x\n---\n# A\n\n---\n\n---\nB\n---\n"), ["# A", "B"]);
	assert.deepEqual(mds("# A\n---\nB\r\n-----\r\nC"), ["# A", "B", "C"]);
	assert.deepEqual(mds("---\n---\nA"), ["A"]);
});
test("leaves --- alone in code, math, comments and tables", () => {
	const code = "```manim\na\n---\nb\n```", tilde = "~~~\n```\n---\n~~~", math = "$$\na\n---\nb\n$$", table = "| a |\n|---|\n| b |";
	for (const x of [code, tilde, math, table, "<!--\n---\n-->"]) assert.deepEqual(mds(x), [x]);
	assert.equal(parseSlides("A\n%%\none\n---\ntwo\n%%\n---\nB").length, 2);
	assert.deepEqual(mds("- - -\n\n***"), ["- - -\n\n***"]);
});
test("^name ties a block to its double, and stays out of titles and layouts", () => {
	const [s] = parseSlides("## Title ^head\n\nText ^a\n\n![[x.png]]\n\n^pic\n\n```\nx ^no\n```");
	assert.equal(s.title, "Title");
	assert.match(s.md, /## Title <span class="np-id np-id-head"><\/span>\n/);
	assert.match(s.md, /\n<span class="np-id np-id-pic"><\/span>\n/);
	assert.ok(s.md.includes("x ^no"));
	assert.equal(arrange(parseSlides("## T\n\nWords\n\n![[x.png]]\n\n^pic")[0].md).kind, "split");
	assert.equal(arrange(parseSlides("![[x.png]] ^a\n\n![[y.png]] ^b")[0].md).kind, "grid");
});

test("an odd %% or $$ in inline code does not swallow the next slides", () => assert.equal(parseSlides("use `%%` and `$$`\n---\nB").length, 2));
test("notes and settings", () => {
	const [s] = parseSlides("%% slide bg=[[a b.jpg]] theme=neon steps %%\n# Hi\n%% say hello %%\n\n%%\nmore\n%%");
	assert.equal(s.md, "# Hi");
	assert.equal(s.notes, "say hello\n\nmore");
	assert.deepEqual(s.props, { bg: "[[a b.jpg]]", theme: "neon", steps: true });
	assert.equal(parseSlides("<!-- .slide: bg=\"red\" -->\nA<!-- keep -->")[0].md, "A<!-- keep -->");
	assert.equal(parseSlides("```tikz\n%% x %%\n```")[0].notes, "");
	assert.equal(parseSlides("%% slides are fun %%\nA")[0].notes, "slides are fun");
});
test("props with quotes", () => assert.deepEqual(parseProps('bg="linear-gradient(red, blue)" dim=0.4'), { bg: "linear-gradient(red, blue)", dim: "0.4" }));
test("+ marks steps, but not in code", () => {
	assert.match(mds("+ a\n\t+ b\n- c")[0], /^- a <span.*\n\t- b <span.*\n- c$/);
	assert.equal(mds("```\n+ a\n```")[0], "```\n+ a\n```");
});
test("shared link and footnote definitions", () => {
	const s = mds("a [^1] [x][l]\n---\nb\n\n[^1]: note\n[l]: https://a.b");
	assert.equal(s[0], "a [^1] [x][l]\n\n[^1]: note\n[l]: https://a.b");
});
test("columns", () => {
	assert.deepEqual(arrange("# T\na\n***\nb"), { head: "# T", cells: ["a", "b"], kind: "columns" });
	assert.deepEqual(arrange("#### k\n# T\n\n***\na\n***\nb"), { head: "#### k\n# T", cells: ["a", "b"], kind: "columns" });
	assert.equal(arrange("```\n***\n```").kind, "stack");
});
test("automatic layouts", () => {
	const tikz = "```tikz\n\\a\n\n\\b\n```";
	assert.deepEqual(arrange("## T\n- a\n- b\n\n![[x.png]]"), { head: "", cells: ["## T\n\n- a\n- b", "![[x.png]]"], kind: "split" });
	assert.deepEqual(arrange("## T\n" + tikz + "\ntext"), { head: "", cells: [tikz, "## T\n\ntext"], kind: "split" });
	assert.deepEqual(arrange("## T\n\n![[a.png]]\n\n![](b.mp4)"), { head: "## T", cells: ["![[a.png]]", "![](b.mp4)"], kind: "grid" });
	assert.deepEqual(arrange(tikz + "\n" + tikz).cells, [tikz, tikz]);
	for (const s of ["## T\n![[a.png]]", "# T\ntext", "a\n\n![[x.png]]\n\nb", "![[some note]]\n\ntext", "![[x.png]]\ncaption"]) assert.equal(arrange(s).kind, "stack", s);
	assert.equal(arrange("a\n\n![[x.png]]", false).kind, "stack");
});
test("speech mode", () => {
	const s = takeSpeech("# T\nSay this.\n\n\tShow this.\n\n- list\n\n\tmore list\n\n> quote\n\n![[a.png]]\n\n| a |\n|---|\n\n```js\nx\n\ny\n```\nAnd this.");
	assert.equal(s.speech, "Say this.\n\nAnd this.");
	assert.equal(s.md, "# T\n\nShow this.\n\n- list\n\n\tmore list\n\n> quote\n\n![[a.png]]\n\n| a |\n|---|\n\n```js\nx\n\ny\n```");
	assert.equal(parseSlides("hello", true)[0].notes, "hello");
	assert.equal(parseSlides("hello")[0].notes, "");
});
test("titles and lines", () => {
	const s = parseSlides("---\na: 1\n---\n![[x.png]]\n## **Big** [[a|idea]]\n---\ntext");
	assert.deepEqual(s.map((x) => x.title), ["Big idea", "text"]);
	assert.deepEqual([3, 4, 5, 6, 99].map((l) => slideAt(s, l)), [0, 0, 0, 1, 1]);
});
