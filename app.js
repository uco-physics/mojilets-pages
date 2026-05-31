import { DEFAULT_OPTIONS, measureText, processText } from "./text-tools.js";

const $ = (id) => document.getElementById(id);
const inputText = $("inputText");
const outputText = $("outputText");
const inputStats = $("inputStats");
const outputStats = $("outputStats");
const statusText = $("statusText");
const summary = $("summary");
const diagnostics = $("diagnostics");
const runButton = $("runButton");
const cancelButton = $("cancelButton");
const smokeMode = new URLSearchParams(window.location.search).has("smoke");

let worker = smokeMode ? null : createWorker();
let jobId = 0;
let timer = 0;

const optionIds = Object.keys(DEFAULT_OPTIONS).filter((key) => $(key));

renderStats();
renderSummary({
  before: measureText(""),
  after: measureText(""),
  operations: [],
  warnings: [],
  elapsedMs: 0
});

if (smokeMode) {
  queueMicrotask(() => {
    $("sampleButton").click();
    $("jsonRelax").checked = true;
    $("jsonPretty").checked = true;
    $("dedupeLines").checked = true;
    run();
  });
}

inputText.addEventListener("input", () => {
  renderStats();
  if ($("autoRun").checked) {
    clearTimeout(timer);
    timer = setTimeout(run, Number($("debounceMs").value || 600));
  }
});

for (const id of optionIds) {
  const element = $(id);
  element.addEventListener("input", () => {
    if ($("autoRun").checked) {
      clearTimeout(timer);
      timer = setTimeout(run, Number($("debounceMs").value || 600));
    }
  });
}

runButton.addEventListener("click", run);
cancelButton.addEventListener("click", cancel);
$("clearButton").addEventListener("click", () => {
  inputText.value = "";
  outputText.value = "";
  diagnostics.textContent = "";
  statusText.textContent = "Cleared";
  renderStats();
});
$("sampleButton").addEventListener("click", () => {
  inputText.value = "\ufeff  Ｈｅｌｌｏ　１２３\t\r\nfoo\u200bbar  \r\nfoo\u200bbar\r\n\r\n\r\n{\"name\":\"MojiLets\", \"tags\":[\"text\",],}\r\n";
  renderStats();
});
$("copyButton").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(outputText.value);
    statusText.textContent = "Copied";
  } catch {
    outputText.focus();
    outputText.select();
    document.execCommand("copy");
    statusText.textContent = "Copied with fallback";
  }
});
$("downloadButton").addEventListener("click", () => {
  const blob = new Blob([outputText.value], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `mojilets-output-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.txt`;
  anchor.click();
  URL.revokeObjectURL(url);
});

function run() {
  const id = ++jobId;
  const input = inputText.value;
  const options = readOptions();
  setBusy(true);
  statusText.textContent = `Processing ${formatNumber(measureText(input).chars)} chars`;

  if (!worker) {
    finish(id, processText(input, options));
    return;
  }

  worker.onmessage = (event) => {
    const message = event.data || {};
    if (message.id !== id) {
      return;
    }
    if (message.type === "done") {
      finish(id, message.result);
    } else if (message.type === "cancelled") {
      setBusy(false);
      statusText.textContent = "Cancelled";
    } else if (message.type === "error") {
      setBusy(false);
      statusText.textContent = `Error: ${message.message}`;
    }
  };

  worker.postMessage({ id, type: "process", input, options });
}

function cancel() {
  jobId += 1;
  if (worker) {
    worker.terminate();
    worker = createWorker();
  }
  setBusy(false);
  statusText.textContent = "Cancelled";
}

function finish(id, result) {
  if (id !== jobId) {
    return;
  }
  outputText.value = result.output;
  setBusy(false);
  statusText.textContent = `Done in ${result.elapsedMs} ms`;
  renderStats(result);
  renderSummary(result);
  if (smokeMode) {
    document.documentElement.dataset.smokeStatus = "done";
    document.documentElement.dataset.smokeOutput = result.output.includes("Hello 123") && result.after.invisible === 0 ? "ok" : "unexpected";
  }
}

function readOptions() {
  const options = {};
  for (const id of optionIds) {
    const element = $(id);
    if (element.type === "checkbox") {
      options[id] = element.checked;
    } else if (element.type === "number") {
      options[id] = Number(element.value);
    } else {
      options[id] = element.value;
    }
  }
  return options;
}

function renderStats(result) {
  const input = result?.before || measureText(inputText.value);
  const output = result?.after || measureText(outputText.value);
  inputStats.textContent = `${formatNumber(input.chars)} chars / ${formatNumber(input.lines)} lines / ${formatNumber(input.bytes)} bytes`;
  outputStats.textContent = `${formatNumber(output.chars)} chars / ${formatNumber(output.lines)} lines / ${formatNumber(output.bytes)} bytes`;
}

function renderSummary(result) {
  const diffChars = result.after.chars - result.before.chars;
  const metrics = [
    ["Input chars", result.before.chars],
    ["Output chars", result.after.chars],
    ["Delta", diffChars],
    ["Input lines", result.before.lines],
    ["Invisible", `${result.before.invisible} -> ${result.after.invisible}`],
    ["Controls", `${result.before.controls} -> ${result.after.controls}`]
  ];
  summary.textContent = "";
  for (const [label, value] of metrics) {
    const item = document.createElement("div");
    item.className = "metric";
    const labelNode = document.createElement("span");
    labelNode.textContent = label;
    const valueNode = document.createElement("strong");
    valueNode.textContent = String(formatNumber(value));
    item.append(labelNode, valueNode);
    summary.append(item);
  }
  diagnostics.textContent = buildDiagnostics(result);
}

function buildDiagnostics(result) {
  if (!$("showDiff").checked) {
    return "";
  }
  const lines = [];
  if (result.operations.length) {
    lines.push("Operations:");
    for (const operation of result.operations) {
      lines.push(`- ${operation.label} (${operation.delta >= 0 ? "+" : ""}${operation.delta} code units)`);
    }
  } else {
    lines.push("No text changes.");
  }
  if (result.warnings.length) {
    lines.push("", "Warnings:");
    for (const warning of result.warnings) {
      lines.push(`- ${warning}`);
    }
  }
  return lines.join("\n");
}

function setBusy(isBusy) {
  runButton.disabled = isBusy;
  cancelButton.disabled = !isBusy;
}

function createWorker() {
  if (!window.Worker) {
    return null;
  }
  try {
    return new Worker("./worker.js", { type: "module" });
  } catch {
    return null;
  }
}

function formatNumber(value) {
  if (typeof value === "number") {
    return new Intl.NumberFormat("ja-JP").format(value);
  }
  return value;
}
