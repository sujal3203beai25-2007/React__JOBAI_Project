/**
 * Starts BOTH the SQLite API server (port 3001) and the Vite dev server with one command:
 *     npm run dev
 * No extra dependency needed — uses Node's child_process.
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`\n  ✖ JobAI's database needs Node.js 22.13 or newer (you have ${process.versions.node}).\n    Download the LTS version from https://nodejs.org and run again.\n`);
  process.exit(1);
}

const run = (name, cmd, args, color) => {
  const child = spawn(cmd, args, { cwd: root, stdio: ["inherit", "pipe", "pipe"] });
  const tag = `\x1b[${color}m[${name}]\x1b[0m `;
  const pipe = (stream, out) => stream.on("data", (d) => out.write(String(d).split("\n").filter(Boolean).map((l) => tag + l).join("\n") + "\n"));
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on("exit", (code) => { console.log(`${tag}exited (${code})`); shutdown(code ?? 0); });
  return child;
};

const children = [
  run("db-api", process.execPath, ["--no-warnings", "server/index.js"], 36),
  run("vite", process.execPath, [join(root, "node_modules", "vite", "bin", "vite.js")], 35)
];

let closing = false;
function shutdown(code = 0) {
  if (closing) return;
  closing = true;
  children.forEach((c) => c.kill());
  setTimeout(() => process.exit(code), 200);
}
process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
