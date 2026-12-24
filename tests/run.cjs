// Starts a separate ScriptToPod service with temporary data, runs the browser tests
// against it and stops it again. Real scripts, settings and exports stay untouched.
// Run: npm run test:e2e   (one file: npm run test:e2e pills.cjs)
// Settings: PYTHON=python3 PLAYWRIGHT=... CHROME=... STP_TEST_PORT=8791
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PORT = process.env.STP_TEST_PORT || '8791';
const URL = `http://127.0.0.1:${PORT}/`;
const TESTS = ['pills.cjs', 'roughcut.cjs'];

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'scripttopod-test-')));
const data = path.join(tmp, 'data');
fs.mkdirSync(data);
// Recordings to browse: the demo episode, and a short sound without a transcript.
const rec = path.join(tmp, 'recordings');
fs.cpSync(path.join(ROOT, 'examples', 'demo', 'audio'), path.join(rec, 'Interviews'), { recursive: true });
fs.writeFileSync(path.join(rec, 'Gong.wav'), tone(6));
const settings = { roots: [rec] };
// Keep the local Whisper/export Python from the real settings, so the AAF can be tested too.
const cfg = path.join(ROOT, 'data', 'config.json');
if (fs.existsSync(cfg)) settings.whisperPython = JSON.parse(fs.readFileSync(cfg, 'utf8')).whisperPython;
fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify(settings));

/** A 440 Hz tone as a 16-bit mono WAV. */
function tone(seconds, rate = 8000) {
  const pcm = Buffer.alloc(seconds * rate * 2);
  for (let i = 0; i < seconds * rate; i++) pcm.writeInt16LE(Math.round(8000 * Math.sin((2 * Math.PI * 440 * i) / rate)), i * 2);
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.length, 4); head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34);
  head.write('data', 36); head.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([head, pcm]);
}

if (!fs.existsSync(path.join(ROOT, 'app', 'index.html'))) {
  console.error('app/index.html is missing. Run `npm run build` first.');
  process.exit(1);
}

const server = spawn(process.env.PYTHON || 'python3', [path.join(ROOT, 'server', 'scripttopod.py'), '--no-browser'], {
  env: { ...process.env, SCRIPTTOPOD_PORT: PORT, SCRIPTTOPOD_DATA: data, SCRIPTTOPOD_EXPORTS: path.join(tmp, 'exports') },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let log = '';
server.stdout.on('data', (d) => (log += d));
server.stderr.on('data', (d) => (log += d));

const stop = (code) => {
  server.kill();
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(code);
};

(async () => {
  await new Promise((r) => setTimeout(r, 300)); // a busy port makes the service quit at once
  for (let i = 0; ; i++) {
    if (server.exitCode !== null) {
      console.error(/already running/.test(log) ? `Port ${PORT} is busy. Set STP_TEST_PORT to a free port.` : 'The test service stopped.\n' + log);
      return stop(1);
    }
    try {
      if ((await fetch(URL + 'api/health')).ok) break;
    } catch {}
    if (i > 50) {
      console.error('The test service did not start.\n' + log);
      return stop(1);
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  let failed = 0;
  for (const t of process.argv.length > 2 ? process.argv.slice(2) : TESTS) {
    console.log(`\n== ${t}`);
    const r = spawnSync(process.execPath, [path.join(__dirname, t)], { stdio: 'inherit', env: { ...process.env, STP_URL: URL, REC: rec } });
    if (r.status !== 0) failed++;
  }
  if (failed) console.log('\nService log:\n' + log);
  stop(failed ? 1 : 0);
})();
