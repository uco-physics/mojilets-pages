import { processText } from "./text-tools.js";

let activeJob = 0;

self.addEventListener("message", (event) => {
  const { id, type, input, options } = event.data || {};
  if (type === "cancel") {
    activeJob += 1;
    self.postMessage({ id, type: "cancelled" });
    return;
  }

  if (type !== "process") {
    return;
  }

  activeJob = id;
  try {
    const result = processText(input, options);
    if (activeJob !== id) {
      self.postMessage({ id, type: "cancelled" });
      return;
    }
    self.postMessage({ id, type: "done", result });
  } catch (error) {
    self.postMessage({ id, type: "error", message: error.message || String(error) });
  }
});
