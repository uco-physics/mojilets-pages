import assert from "node:assert/strict";
import {
  applyReplacements,
  measureText,
  parseBulkRules,
  processText,
  splitDelimitedLine,
  transformJson,
  visualizeInvisible
} from "../text-tools.js";

test("normalizes full-width text and strips invisible characters", () => {
  const result = processText("\ufeff ＡＢＣ１２３\u200b ", {
    normalizeEnabled: true,
    normalizeForm: "NFKC",
    stripInvisible: true,
    trimLines: true
  });
  assert.equal(result.output, "ABC123");
  assert.equal(result.after.invisible, 0);
});

test("normalizes mixed newlines and collapses blank lines", () => {
  const result = processText("a\r\n\r\n\r\nb\rc", {
    newlineMode: "lf",
    collapseBlankLines: true,
    trimLines: false,
    removeTrailing: false,
    normalizeEnabled: false,
    stripInvisible: false
  });
  assert.equal(result.output, "a\n\nb\nc");
});

test("deduplicates lines while preserving first occurrence", () => {
  const result = processText("b\na\nb\n\n", {
    dedupeLines: true,
    ignoreEmptyDedupe: true,
    normalizeEnabled: false,
    stripInvisible: false,
    trimLines: false,
    removeTrailing: false,
    collapseBlankLines: false
  });
  assert.equal(result.output, "b\na\n\n");
});

test("literal and regex replacement are resilient", () => {
  assert.equal(applyReplacements("Foo foo", {
    findText: "foo",
    replaceText: "bar",
    regexMode: false,
    ignoreCase: true,
    bulkRules: ""
  }).text, "bar bar");

  const invalid = applyReplacements("abc", {
    findText: "[",
    replaceText: "x",
    regexMode: true,
    ignoreCase: false,
    bulkRules: ""
  });
  assert.equal(invalid.text, "abc");
  assert.equal(invalid.warnings.length, 1);
});

test("bulk rules parse literal and regex formats", () => {
  const rules = parseBulkRules("foo => bar\n/\\d+/i => N");
  assert.deepEqual(rules, [
    { find: "foo", replace: "bar", regex: false },
    { find: "\\d+", replace: "N", regex: true, ignoreCase: true }
  ]);
});

test("csv-style parser handles quoted delimiters", () => {
  assert.deepEqual(splitDelimitedLine('"a,b", c, ""', ","), ["a,b", " c", " "]);
  const result = processText('"a,b", c, ""', {
    csvTrimCells: true,
    delimiterFrom: ",",
    delimiterTo: "\t",
    normalizeEnabled: false,
    stripInvisible: false,
    trimLines: false,
    removeTrailing: false,
    collapseBlankLines: false
  });
  assert.equal(result.output, "a,b\tc\t");
});

test("json formatting supports trailing comma cleanup", () => {
  const result = transformJson('{"a":1, "b":[2,],}', {
    jsonPretty: true,
    jsonMinify: false,
    jsonRelax: true
  });
  assert.equal(result.text, '{\n  "a": 1,\n  "b": [\n    2\n  ]\n}');
});

test("visualize invisible characters uses plain text markers", () => {
  assert.equal(visualizeInvisible("a\u200bb\tc"), "a[ZWSP]b[TAB]c");
});

test("large text path completes without changing safe defaults", () => {
  const source = "abc  \n".repeat(10000);
  const result = processText(source, {
    normalizeEnabled: false,
    stripInvisible: true,
    removeTrailing: true,
    trimLines: false,
    collapseBlankLines: false
  });
  assert.equal(result.after.lines, 10001);
  assert.equal(result.output.includes("  "), false);
});

test("measurement counts unicode code points and bytes", () => {
  const measured = measureText("a😀");
  assert.equal(measured.chars, 2);
  assert.equal(measured.bytes, 5);
});

function test(name, fn) {
  try {
    fn();
    console.log(`ok - ${name}`);
  } catch (error) {
    console.error(`not ok - ${name}`);
    throw error;
  }
}
