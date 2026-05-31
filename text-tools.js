const INVISIBLE_PATTERN = /[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\uffa0]/g;
const CONTROL_PATTERN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g;
const NEWLINE_PATTERN = /\r\n|\r|\n/g;
const VISIBLE_MARKS = new Map([
  ["\u00a0", "⍽"],
  ["\u200b", "[ZWSP]"],
  ["\u200c", "[ZWNJ]"],
  ["\u200d", "[ZWJ]"],
  ["\ufeff", "[BOM]"],
  ["\t", "[TAB]"]
]);

export const DEFAULT_OPTIONS = Object.freeze({
  normalizeEnabled: true,
  normalizeForm: "NFKC",
  stripInvisible: true,
  stripControls: false,
  trimLines: true,
  removeTrailing: true,
  collapseSpaces: false,
  tabsToSpaces: false,
  tabSize: 2,
  newlineMode: "lf",
  collapseBlankLines: true,
  dedupeLines: false,
  ignoreEmptyDedupe: true,
  sortLines: false,
  findText: "",
  replaceText: "",
  regexMode: false,
  ignoreCase: false,
  bulkRules: "",
  delimiterFrom: ",",
  delimiterTo: ",",
  csvTrimCells: false,
  csvDropEmptyColumns: false,
  jsonPretty: false,
  jsonMinify: false,
  jsonRelax: false,
  showInvisible: false
});

export function processText(input, rawOptions = {}) {
  const options = normalizeOptions(rawOptions);
  const startedAt = now();
  let output = String(input ?? "");
  const warnings = [];
  const operations = [];
  const before = measureText(output);

  const change = (label, next) => {
    const previous = output;
    output = String(next);
    if (previous !== output) {
      operations.push({
        label,
        delta: output.length - previous.length
      });
    }
  };

  if (options.normalizeEnabled && options.normalizeForm) {
    try {
      change(`Unicode ${options.normalizeForm}`, output.normalize(options.normalizeForm));
    } catch (error) {
      warnings.push(`Unicode normalization skipped: ${error.message}`);
    }
  }

  if (options.stripInvisible) {
    change("Removed invisible characters", output.replace(INVISIBLE_PATTERN, ""));
  }

  if (options.stripControls) {
    change("Removed control characters", output.replace(CONTROL_PATTERN, ""));
  }

  if (options.tabsToSpaces) {
    change("Tabs to spaces", output.replace(/\t/g, " ".repeat(options.tabSize)));
  }

  if (options.removeTrailing) {
    change("Removed trailing whitespace", output.replace(/[ \t\u00a0\u3000]+$/gm, ""));
  }

  if (options.trimLines) {
    change("Trimmed lines", output.split(/\r\n|\r|\n/).map((line) => line.trim()).join("\n"));
  }

  if (options.collapseSpaces) {
    change("Collapsed spaces", output.replace(/[ \t\u00a0\u3000]{2,}/g, " "));
  }

  const replacements = applyReplacements(output, options);
  output = replacements.text;
  operations.push(...replacements.operations);
  warnings.push(...replacements.warnings);

  if (options.csvTrimCells || options.csvDropEmptyColumns || options.delimiterFrom !== options.delimiterTo) {
    const csv = transformDelimited(output, options);
    output = csv.text;
    if (csv.changed) {
      operations.push({ label: "CSV-style transform", delta: csv.text.length - csv.previousLength });
    }
    warnings.push(...csv.warnings);
  }

  if (options.jsonPretty || options.jsonMinify) {
    const json = transformJson(output, options);
    output = json.text;
    if (json.changed) {
      operations.push({ label: options.jsonMinify ? "JSON minified" : "JSON formatted", delta: json.text.length - json.previousLength });
    }
    warnings.push(...json.warnings);
  }

  output = normalizeLineEndings(output, options.newlineMode);

  if (options.collapseBlankLines) {
    change("Collapsed blank lines", output.replace(/(?:[ \t]*\n){3,}/g, "\n\n"));
  }

  if (options.dedupeLines || options.sortLines) {
    const lines = output.split(/\n/);
    let nextLines = options.dedupeLines ? dedupeLines(lines, options.ignoreEmptyDedupe) : lines;
    if (options.sortLines) {
      nextLines = [...nextLines].sort((a, b) => a.localeCompare(b, "ja"));
    }
    change("Line transform", nextLines.join("\n"));
  }

  if (options.showInvisible) {
    change("Visualized invisible characters", visualizeInvisible(output));
  }

  const after = measureText(output);
  return {
    output,
    before,
    after,
    changed: input !== output,
    operations,
    warnings,
    elapsedMs: Math.max(0, Math.round((now() - startedAt) * 10) / 10)
  };
}

export function measureText(value) {
  const text = String(value ?? "");
  const lines = text.length === 0 ? 0 : text.split(NEWLINE_PATTERN).length;
  const bytes = new TextEncoder().encode(text).length;
  return {
    chars: [...text].length,
    codeUnits: text.length,
    bytes,
    lines,
    invisible: countMatches(text, INVISIBLE_PATTERN),
    controls: countMatches(text, CONTROL_PATTERN)
  };
}

export function normalizeOptions(rawOptions = {}) {
  const options = { ...DEFAULT_OPTIONS, ...rawOptions };
  const form = String(options.normalizeForm || "").toUpperCase();
  return {
    ...options,
    normalizeForm: ["NFC", "NFD", "NFKC", "NFKD"].includes(form) ? form : "",
    tabSize: clampInteger(options.tabSize, 1, 12, 2),
    newlineMode: ["lf", "crlf", "cr", "keep"].includes(options.newlineMode) ? options.newlineMode : "lf",
    delimiterFrom: decodeToken(options.delimiterFrom || ","),
    delimiterTo: decodeToken(options.delimiterTo || ",")
  };
}

export function applyReplacements(text, options) {
  let output = String(text);
  const operations = [];
  const warnings = [];

  const applyOne = (pattern, replacement, regexMode, ignoreCase) => {
    if (!pattern) {
      return;
    }
    const previous = output;
    try {
      if (regexMode) {
        const flags = ignoreCase ? "giu" : "gu";
        output = output.replace(new RegExp(pattern, flags), replacement);
      } else {
        output = replaceAllLiteral(output, pattern, replacement, ignoreCase);
      }
      if (previous !== output) {
        operations.push({ label: `Replace ${pattern}`, delta: output.length - previous.length });
      }
    } catch (error) {
      warnings.push(`Replacement skipped for "${pattern}": ${error.message}`);
    }
  };

  applyOne(options.findText, options.replaceText, options.regexMode, options.ignoreCase);

  for (const rule of parseBulkRules(options.bulkRules)) {
    applyOne(rule.find, rule.replace, rule.regex, rule.ignoreCase ?? options.ignoreCase);
  }

  return { text: output, operations, warnings };
}

export function parseBulkRules(rawRules) {
  return String(rawRules || "")
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => {
      const arrowIndex = line.indexOf("=>");
      if (arrowIndex === -1) {
        return null;
      }
      const left = line.slice(0, arrowIndex).trim();
      const right = line.slice(arrowIndex + 2).trim();
      const regex = left.startsWith("/") && left.lastIndexOf("/") > 0;
      if (!regex) {
        return { find: decodeToken(left), replace: decodeToken(right), regex: false };
      }
      const lastSlash = left.lastIndexOf("/");
      const flags = left.slice(lastSlash + 1);
      return {
        find: left.slice(1, lastSlash),
        replace: decodeToken(right),
        regex: true,
        ignoreCase: flags.includes("i")
      };
    })
    .filter(Boolean);
}

export function transformDelimited(text, options) {
  const previousLength = text.length;
  const warnings = [];
  const from = options.delimiterFrom || ",";
  const to = options.delimiterTo || ",";

  const next = text.split(/\r\n|\r|\n/).map((line) => {
    const cells = splitDelimitedLine(line, from);
    let normalized = options.csvTrimCells ? cells.map((cell) => cell.trim()) : cells;
    if (options.csvDropEmptyColumns) {
      normalized = normalized.filter((cell) => cell !== "");
    }
    return normalized.map((cell) => quoteDelimitedCell(cell, to)).join(to);
  }).join("\n");

  return {
    text: next,
    changed: next !== text,
    previousLength,
    warnings
  };
}

export function splitDelimitedLine(line, delimiter = ",") {
  if (!delimiter) {
    return [line];
  }
  const cells = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    const next = line[index + 1];
    if (char === '"' && quoted && next === '"') {
      current += '"';
      index += 1;
      continue;
    }
    if (char === '"') {
      quoted = !quoted;
      continue;
    }
    if (!quoted && line.startsWith(delimiter, index)) {
      cells.push(current);
      current = "";
      index += delimiter.length - 1;
      continue;
    }
    current += char;
  }
  cells.push(current);
  return cells;
}

export function transformJson(text, options) {
  const previousLength = text.length;
  let source = text.trim();
  const warnings = [];
  if (options.jsonRelax) {
    source = source.replace(/,\s*([}\]])/g, "$1");
  }
  try {
    const parsed = JSON.parse(source);
    return {
      text: JSON.stringify(parsed, null, options.jsonMinify ? 0 : 2),
      changed: true,
      previousLength,
      warnings
    };
  } catch (error) {
    warnings.push(`JSON transform skipped: ${error.message}`);
    return { text, changed: false, previousLength, warnings };
  }
}

export function visualizeInvisible(text) {
  return String(text).replace(/[\u00a0\u200b\u200c\u200d\ufeff\t]/g, (char) => VISIBLE_MARKS.get(char) || `[U+${char.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}]`);
}

function normalizeLineEndings(text, mode) {
  if (mode === "keep") {
    return text;
  }
  const newline = mode === "crlf" ? "\r\n" : mode === "cr" ? "\r" : "\n";
  return text.replace(NEWLINE_PATTERN, newline);
}

function dedupeLines(lines, ignoreEmpty) {
  const seen = new Set();
  const result = [];
  for (const line of lines) {
    if (ignoreEmpty && line === "") {
      result.push(line);
      continue;
    }
    if (seen.has(line)) {
      continue;
    }
    seen.add(line);
    result.push(line);
  }
  return result;
}

function replaceAllLiteral(text, find, replacement, ignoreCase) {
  if (!ignoreCase) {
    return text.split(find).join(replacement);
  }
  return text.replace(new RegExp(escapeRegExp(find), "giu"), replacement);
}

function quoteDelimitedCell(cell, delimiter) {
  if (!cell.includes(delimiter) && !/["\r\n]/.test(cell)) {
    return cell;
  }
  return `"${cell.replace(/"/g, '""')}"`;
}

function decodeToken(value) {
  return String(value)
    .replace(/\\t/g, "\t")
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r");
}

function countMatches(text, pattern) {
  const matches = text.match(new RegExp(pattern.source, pattern.flags));
  return matches ? matches.length : 0;
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function clampInteger(value, min, max, fallback) {
  const number = Number.parseInt(value, 10);
  if (!Number.isFinite(number)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, number));
}

function now() {
  if (typeof performance !== "undefined" && performance.now) {
    return performance.now();
  }
  return Date.now();
}
