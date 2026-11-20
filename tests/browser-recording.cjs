// Run with Node 22+ and Chromium: node tests/browser-recording.cjs
// An isolated browser captures a generated tone for one real minute using the
// shared PCM recorder library (src/lib/browserRecording.ts). This verifies the
// underlying audio capture and upload pipeline independently of the note-taking UI.
// The voice UI controls have been removed from the competition branch; this test
// covers the audio library that could be reused by other features. No mic or IBM.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const os = require('node:os');
const { once } = require('node:events');
const { spawn } = require('node:child_process');
const ts = require('typescript');
require('./register.cjs');
const { extractAudioDuration } = require('../src/lib/audioDuration');
const { MAX_AUDIO_SECONDS } = require('../src/lib/captureLimits');

async function main() {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'rally-note-audio-smoke-'));
  const profile = path.join(temp, 'chrome');
  const root = path.resolve(__dirname, '..');
  let child, server, timeout;
  let requests = 0, transcriptions = 0, measured = 0, legacySeconds = 0;
  let complete, fail;
  const done = new Promise((resolve, reject) => { complete = resolve; fail = reject; });
  const script = await fs.readFile(path.join(root, 'public/pcm-recorder.js'), 'utf8');
  const modules = {};
  for (const name of ['pcmWav', 'browserRecording']) {
    const source = await fs.readFile(path.join(root, 'src/lib', name + '.ts'), 'utf8');
    modules['/' + name] = ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    }).outputText;
  }
  const page = `<!doctype html><title>RallyNote browser recording acceptance</title><script type="module">
    import { startPcmRecorder } from '/browserRecording';
    try {
      const audio = new AudioContext();
      await audio.resume();
      const source = audio.createOscillator();
      const stream = audio.createMediaStreamDestination();
      source.connect(stream);
      source.start();
      const legacy = new MediaRecorder(stream.stream, { mimeType: "audio/webm;codecs=opus" });
      const chunks = [];
      legacy.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      legacy.onstop = async () => {
        const clip = new Blob(chunks, { type: legacy.mimeType });
        await fetch("/legacy", { method: "POST", body: clip });
      };
      legacy.start();
      setTimeout(() => legacy.stop(), 1200);
      await startPcmRecorder(audio, stream.stream, ${MAX_AUDIO_SECONDS}, new AbortController().signal, async blob => {
        try {
          source.stop();
          await audio.close();
          const data = new FormData();
          data.append('audio', blob, 'lesson.wav');
          const res = await fetch('/voice', { method: 'POST', body: data });
          const result = await res.json();
          if (!res.ok || result.transcript !== 'Test tone accepted.') throw Error('Voice route returned ' + res.status);
          await fetch('/done', { method: 'POST' });
        } catch (e) { await fetch('/error', {method:'POST', body: String(e)}); }
      }, () => fetch('/error', {method:'POST', body:'Recorder failed.'}));
    } catch (e) { await fetch('/error', {method:'POST', body:String(e)}); }
    </script>`;

  const adapter = require('../src/lib/ibmStt');
  const previousTranscribe = adapter.transcribeWithWatsonStt;
  const previousMode = process.env.APP_AI_MODE;
  const externalFetch = global.fetch;
  // Only the browser makes HTTP requests, all to this temporary loopback server.
  global.fetch = () => { throw Error('Unexpected server-side network request.'); };
  process.env.APP_AI_MODE = 'live';
  // This standalone CLI uses fake configuration even if the parent shell has credentials.
  process.env.IBM_STT_APIKEY = 'audio-browser-test';
  process.env.IBM_STT_URL = 'https://speech.example.invalid';
  adapter.transcribeWithWatsonStt = async (bytes, mime) => {
    transcriptions++;
    assert.equal(mime, 'audio/wav');
    measured = extractAudioDuration(bytes, mime);
    assert.equal(measured, MAX_AUDIO_SECONDS);
    assert.ok(bytes.subarray(44).some(value => value !== 0), 'tone should contain actual audio');
    return 'Test tone accepted.';
  };
  const { POST } = require('../src/app/api/voice/transcribe/route');
  try {
    server = http.createServer(async (req, res) => {
      try {
        const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
        if (pathname === '/' || pathname === '/pcm-recorder.js' || Object.hasOwn(modules, pathname)) {
          res.setHeader('content-security-policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; connect-src 'self'");
          res.setHeader('content-type', pathname === '/' ? 'text/html' : 'application/javascript');
          return res.end(pathname === '/' ? page : pathname === '/pcm-recorder.js' ? script : modules[pathname]);
        }
        if (req.method !== 'POST') { res.writeHead(404); return res.end(); }
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        if (pathname === '/legacy') {
          legacySeconds = extractAudioDuration(Buffer.concat(chunks), req.headers['content-type']);
          assert.ok(legacySeconds > 0 && legacySeconds < 3, 'real Chromium WebM/Opus duration');
          return res.end();
        }
        if (pathname === '/voice') {
          requests++;
          const result = await POST(new Request('http://127.0.0.1/voice', {
            method: 'POST', headers: { 'content-type': req.headers['content-type'] }, body: Buffer.concat(chunks),
          }));
          res.writeHead(result.status, { 'content-type': 'application/json' });
          return res.end(await result.text());
        }
        if (pathname === '/done') { res.end(); complete(); return; }
        if (pathname === '/error') throw Error(Buffer.concat(chunks).toString().slice(0, 300));
        res.writeHead(404); res.end();
      } catch (error) { res.writeHead(500); res.end(); fail(error); }
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const candidates = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean);
    let chrome;
    for (const candidate of candidates) {
      if (await fs.access(candidate).then(() => true, () => false)) { chrome = candidate; break; }
    }
    if (!chrome) throw Error('Set CHROME_PATH to the installed Chromium executable.');
    child = spawn(chrome, ['--headless=new', '--no-first-run', '--disable-extensions', '--disable-background-networking',
      '--disable-sync', '--autoplay-policy=no-user-gesture-required', '--user-data-dir=' + profile,
      'http://127.0.0.1:' + server.address().port + '/'], { windowsHide: true, stdio: 'ignore' });
    child.once('error', fail);
    child.once('exit', code => fail(Error('Browser exited: ' + code)));
    timeout = setTimeout(() => fail(Error('Timed out waiting for browser recording.')), 110000);
    await done;
    assert.ok(legacySeconds > 0);
    console.log('PASS Chromium MediaRecorder WebM/Opus measured ' + legacySeconds + 's from its audio packets.');
    assert.equal(requests, 1);
    assert.equal(transcriptions, 1);
    console.log('PASS browser-generated ' + measured + 's PCM recording → one upload → one mock transcription.');
  } finally {
    clearTimeout(timeout);
    if (child && child.exitCode === null && child.pid) {
      const closed = once(child, 'exit');
      child.kill();
      await Promise.race([closed, new Promise(resolve => setTimeout(resolve, 3000))]);
    }
    if (server?.listening) {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
    adapter.transcribeWithWatsonStt = previousTranscribe;
    global.fetch = externalFetch;
    if (previousMode === undefined) delete process.env.APP_AI_MODE; else process.env.APP_AI_MODE = previousMode;
    await fs.rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
