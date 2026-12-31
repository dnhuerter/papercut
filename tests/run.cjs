// Runs the browser tests. Every test file gets its own Papercut service with temporary
// data, so they run side by side, and real scripts, settings and exports stay untouched.
// Run: npm run test:e2e   (one file: npm run test:e2e pills.cjs)
// Settings: PYTHON=python3 PLAYWRIGHT=... CHROME=... STP_TEST_PORT=8791 (first of one port per file)
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const FIRST_PORT = Number(process.env.STP_TEST_PORT || 8791);
const TESTS = [
  "app.cjs",
  "feedback.cjs",
  "linked.cjs",
  "links.cjs",
  "long-clip.cjs",
  "meaning.cjs",
  "moved.cjs",
  "name.cjs",
  "nearby.cjs",
  "outline.cjs",
  "pages.cjs",
  "passage.cjs",
  "pills.cjs",
  "read.cjs",
  "roles.cjs",
  "saving.cjs",
  "roughcut.cjs",
  "sound.cjs",
  "speakers.cjs",
  "speed.cjs",
  "start.cjs",
  "theme.cjs",
  "used.cjs",
  "web.cjs",
  "whole.cjs",
  "word.cjs",
  "word-export.cjs",
  "word-layout.cjs",
  "word-original.cjs",
  "writing.cjs",
  "zoom.cjs",
];

/** Data folder and recordings for one service: the demo episode and a short sound without a transcript. */
function prepare() {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "scripttopod-test-")));
  const dirs = { tmp, data: path.join(tmp, "data"), exports: path.join(tmp, "exports"), recordings: path.join(tmp, "recordings") };
  fs.cpSync(path.join(ROOT, "examples", "demo", "audio"), path.join(dirs.recordings, "Interviews"), { recursive: true });
  fs.writeFileSync(path.join(dirs.recordings, "Gong.wav"), tone(6));
  const settings = { roots: [dirs.recordings] };
  fs.mkdirSync(dirs.data);
  fs.writeFileSync(path.join(dirs.data, "config.json"), JSON.stringify(settings));
  return dirs;
}

/** A 440 Hz tone as a 16-bit mono WAV. */
function tone(seconds, rate = 8000) {
  const pcm = Buffer.alloc(seconds * rate * 2);
  for (let i = 0; i < seconds * rate; i++) pcm.writeInt16LE(Math.round(8000 * Math.sin((2 * Math.PI * 440 * i) / rate)), i * 2);
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + pcm.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([head, pcm]);
}

/** Starts a program and collects what it prints; `done` resolves with its exit code. */
function start(command, args, env) {
  const child = spawn(command, args, { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  const run = { child, output: "", done: new Promise((r) => child.on("close", r)) };
  child.stdout.on("data", (d) => (run.output += d));
  child.stderr.on("data", (d) => (run.output += d));
  return run;
}

async function untilReady(service, url) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await wait(300); // a busy port makes the service quit at once
  for (let i = 0; i < 50; i++) {
    if (service.child.exitCode !== null) throw new Error("The test service stopped. Is the port busy? Set STP_TEST_PORT.");
    if (
      await fetch(`${url}api/health`).then(
        (r) => r.ok,
        () => false,
      )
    )
      return;
    await wait(200);
  }
  throw new Error("The test service did not start.");
}

/** Runs one test file against its own service and returns whether it passed. */
async function runTest(file, port) {
  const dirs = prepare();
  const url = `http://127.0.0.1:${port}/`;
  const service = start(process.env.PYTHON || "python3", [path.join(ROOT, "server", "scripttopod.py"), "--no-browser"], {
    SCRIPTTOPOD_PORT: String(port),
    SCRIPTTOPOD_DATA: dirs.data,
    SCRIPTTOPOD_EXPORTS: dirs.exports,
    SCRIPTTOPOD_PRIVATE_LINKS: "1", // links to a web server in the test
    SCRIPTTOPOD_MEANING_WORKER: path.join(__dirname, "meaning_stand_in.py"), // no language model needed
    SCRIPTTOPOD_VOICE_WORKER: path.join(__dirname, "voice_stand_in.py"), // and no AI voice
  });
  let passed = false,
    report;
  try {
    await untilReady(service, url);
    const test = start(process.execPath, [path.join(__dirname, file)], { STP_URL: url, REC: dirs.recordings });
    passed = (await test.done) === 0;
    report = test.output;
  } catch (e) {
    report = e.message;
  }
  service.child.kill();
  await service.done;
  fs.rmSync(dirs.tmp, { recursive: true, force: true });
  console.log(`\n== ${file}\n${report}${passed ? "" : `\nService log:\n${service.output}`}`);
  return passed;
}

(async () => {
  if (!fs.existsSync(path.join(ROOT, "app", "index.html"))) throw new Error("app/index.html is missing. Run `npm run build` first.");
  const files = process.argv.length > 2 ? process.argv.slice(2) : TESTS;
  const passed = await Promise.all(files.map((file, i) => runTest(file, FIRST_PORT + i)));
  process.exitCode = passed.every(Boolean) ? 0 : 1;
})();
