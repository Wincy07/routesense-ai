const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");

const root = __dirname;
const pyPreferred = "C:\\Users\\wincy\\AppData\\Local\\Programs\\Python\\Python314\\python.exe";
const pythonCmd = fs.existsSync(pyPreferred) ? pyPreferred : "python";
const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";

const services = [
  {
    name: "ML",
    color: "\x1b[36m", // cyan
    cmd: pythonCmd,
    args: ["-u", "app.py"],
    cwd: path.join(root, "ml-service"),
  },
  {
    name: "API",
    color: "\x1b[32m", // green
    cmd: "node",
    args: ["src/server.js"],
    cwd: path.join(root, "backend"),
  },
  {
    name: "UI",
    color: "\x1b[35m", // magenta
    cmd: "node",
    args: [path.join(root, "frontend", "node_modules", "vite", "bin", "vite.js")],
    cwd: path.join(root, "frontend"),
  },
];

const reset = "\x1b[0m";
const children = [];

function prefixStream(stream, label, color) {
  let buffer = "";
  stream.on("data", (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop();
    for (const line of lines) {
      if (line.trim()) console.log(`${color}[${label}]${reset} ${line}`);
    }
  });
  stream.on("end", () => {
    if (buffer.trim()) console.log(`${color}[${label}]${reset} ${buffer}`);
  });
}

console.log("\n🚀 Starting RouteSense AI (ML + Backend + Frontend)...\n");
console.log("   ML Service  : http://127.0.0.1:8000/health");
console.log("   Backend API : http://127.0.0.1:5000/api/health");
console.log("   Frontend UI : http://localhost:5173\n");
console.log("   Press Ctrl+C to stop all services.\n");

for (const svc of services) {
  const child = spawn(svc.cmd, svc.args, {
    cwd: svc.cwd,
    shell: Boolean(svc.shell),
    stdio: ["ignore", "pipe", "pipe"],
  });
  prefixStream(child.stdout, svc.name, svc.color);
  prefixStream(child.stderr, svc.name, svc.color);
  child.on("error", (err) => {
    console.error(`${svc.color}[${svc.name}]${reset} Failed to start: ${err.message}`);
  });
  child.on("exit", (code) => {
    console.log(`${svc.color}[${svc.name}]${reset} exited with code ${code}`);
  });
  children.push(child);
}

function shutdown() {
  console.log("\nStopping all RouteSense AI services...");
  for (const child of children) {
    if (!child.killed) {
      if (process.platform === "win32") {
        spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
      } else {
        child.kill("SIGTERM");
      }
    }
  }
  setTimeout(() => process.exit(0), 500);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
