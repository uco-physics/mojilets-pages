import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { extname, join, normalize, relative, resolve } from "node:path";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { mkdtemp, rm } from "node:fs/promises";
import assert from "node:assert/strict";

const root = resolve(import.meta.dirname, "..");
const chromium = process.env.CHROMIUM_BIN || "/snap/bin/chromium";
const userDataDir = await mkdtemp(join(tmpdir(), "mojilets-chromium-"));

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url || "/", "http://127.0.0.1");
    const pathname = url.pathname === "/" ? "/index.html" : url.pathname;
    const file = normalize(join(root, pathname));
    if (!relative(root, file).startsWith("..")) {
      response.setHeader("Content-Type", contentType(file));
      createReadStream(file).pipe(response);
      return;
    }
    response.writeHead(404).end("not found");
  } catch (error) {
    response.writeHead(500).end(error.message);
  }
});

await new Promise((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
const { port } = server.address();
const target = `http://127.0.0.1:${port}/?smoke=1`;

try {
  const dom = await runChromium(target);
  assert.match(dom, /data-smoke-status="done"/);
  assert.match(dom, /data-smoke-output="ok"/);
  console.log(`browser smoke passed on ${target}`);
} finally {
  await new Promise((resolveClose) => server.close(resolveClose));
  await rm(userDataDir, { recursive: true, force: true });
}

async function runChromium(url) {
  await readFile(chromium).catch((error) => {
    throw new Error(`Chromium binary is not readable at ${chromium}: ${error.message}`);
  });

  const args = [
    "--headless",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-dev-shm-usage",
    "--disable-sync",
    "--no-first-run",
    "--no-default-browser-check",
    `--user-data-dir=${userDataDir}`,
    "--host-resolver-rules=MAP * 0.0.0.0, EXCLUDE 127.0.0.1",
    "--dump-dom",
    url
  ];

  const child = spawn(chromium, args, { stdio: ["ignore", "pipe", "pipe"] });
  const timeout = setTimeout(() => {
    child.kill("SIGKILL");
  }, 30000);
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    stdout += chunk;
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });

  const code = await new Promise((resolveExit) => child.on("exit", resolveExit));
  clearTimeout(timeout);
  if (code !== 0) {
    throw new Error(`Chromium exited with ${code}\n${stderr}`);
  }
  return stdout;
}

function contentType(file) {
  const extension = extname(file);
  if (extension === ".html") return "text/html; charset=utf-8";
  if (extension === ".js") return "text/javascript; charset=utf-8";
  if (extension === ".css") return "text/css; charset=utf-8";
  if (extension === ".json") return "application/json; charset=utf-8";
  return "text/plain; charset=utf-8";
}
