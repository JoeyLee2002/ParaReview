import test from "node:test";
import assert from "node:assert/strict";
import { sections, request, parseAI, restore, linesFrom } from "../src/core.js";

const rows = [
  { top: 70, bottom: 80, size: 10, text: "Test.", right: 150 },
  { top: 130, bottom: 145, size: 12, text: "Second paragraph", right: 170 },
];
const parts = sections(1, rows, 200),
  doc = { parts, document: "abc" };
const pages = [null, { height: 200, rows }];
const item = {
  id: parts[0].id,
  summary: "Review",
  links: ["https://doi.org/10.1234/example"],
};
function parse(items) {
  return parseAI(JSON.stringify({ document: "abc", items }), doc);
}

test("continuous coverage, whole page and empty scenes", () => {
  assert.equal(parts.length, 2);
  assert.equal(parts[0].start, 0);
  assert.equal(parts[0].end, parts[1].start);
  assert.equal(parts[1].end, 200);
  assert.equal(sections(1, rows, 200, true).length, 1);
  assert.equal(sections(1, [], 200)[0].text, "");
});
test("strip marginal numbers but not an isolated number", () => {
  const w = (str, x, y) => ({
    str,
    width: 8,
    height: 10,
    transform: [1, 0, 0, 1, x, y],
  });
  const rows = linesFrom([w("1", 20, 5), w("Body", 65, 5), w("20", 20, 20)], {
    width: 600,
    convertToViewportPoint: (x, y) => [x, y],
  });
  assert.deepEqual(
    rows.map((x) => x.text),
    ["Body", "20"],
  );
});
test("prompt excludes private annotations and other segments", () => {
  const s = request(
    doc,
    [{ ...parts[0], note: "private note", ai: { summary: "do not leak" } }],
    "中文",
    "review",
  );
  assert.doesNotMatch(s, /private note|do not leak|Second paragraph/);
  assert.equal(JSON.parse(s).document, "abc");
});
test("response bound to document and accepted partially", () => {
  const fenced =
    "```json\n" + JSON.stringify({ document: "abc", items: [item] }) + "\n```";
  assert.equal(parseAI(fenced, doc)[0].part, parts[0]);
  assert.throws(() => parseAI(fenced, { ...doc, document: "wrong" }));
});
test("invalid responses fail without altering application state", () => {
  for (const items of [
    [item, item],
    [{ ...item, id: "wrong" }],
    [item, { id: parts[1].id, summary: "" }],
    [{ ...item, links: ["javascript:alert()"] }],
    [],
  ])
    assert.throws(() => parse(items));
  assert.equal(parts[0].ai, undefined);
});
test("project round trip; ignore replaced source text and reject gaps", () => {
  const snap = {
    ...doc,
    schema: "parareview/1",
    parts: parts.map((p) => ({ ...p, note: "ok", text: "fake" })),
  };
  const restored = restore(snap, doc, pages);
  assert.equal(restored[0].note, "ok");
  assert.equal(restored[0].text, "Test.");
  assert.throws(() =>
    restore({ ...snap, parts: snap.parts.slice(0, 1) }, doc, pages),
  );
  assert.throws(() => restore({ ...snap, document: "wrong" }, doc, pages));
});
