const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const config = require('../next.config.ts').default;

const noteRoutes = ['/api/voice/transcribe', '/api/notes/summarize', '/api/notes/reflect', '/api/notes/chat-draft'];
const otherRoutes = ['/api/knowledge/check', '/api/knowledge/related', '/api/lessons/brief', '/api/questions/suggest'];
const flags = ['SCHOOL_LIVE_NOTES', 'SCHOOL_LIVE_AI', 'SCHOOL_LIVE_PORT'];

function configure(values = {}) {
  for (const key of flags) delete process.env[key];
  Object.assign(process.env, values);
}

afterEach(() => configure());

function expectedRoutes(sources, port) {
  return {
    beforeFiles: sources.map(source => ({ source, destination: `http://127.0.0.1:${port}${source}` })),
    afterFiles: [],
    fallback: [],
  };
}

test('school uses local routes unless a forwarding mode is explicitly enabled', async () => {
  configure();
  assert.deepEqual(await config.rewrites(), []);
  configure({ SCHOOL_LIVE_AI: 'true', SCHOOL_LIVE_NOTES: '0', SCHOOL_LIVE_PORT: 'invalid' });
  assert.deepEqual(await config.rewrites(), []);
});

test('notes mode forwards only legacy note and tutor routes to the default loopback port', async () => {
  configure({ SCHOOL_LIVE_NOTES: '1' });
  assert.deepEqual(await config.rewrites(), expectedRoutes(noteRoutes, 3000));
});

test('all mode forwards all eight named routes on port 3211 with or without notes mode', async () => {
  for (const notes of ['0', '1']) {
    configure({ SCHOOL_LIVE_AI: '1', SCHOOL_LIVE_NOTES: notes, SCHOOL_LIVE_PORT: '3211' });
    assert.deepEqual(await config.rewrites(), expectedRoutes([...noteRoutes, ...otherRoutes], 3211));
  }
});

test('configured port accepts integer bounds and rejects malformed destinations in live mode', async () => {
  for (const port of ['1', '3211', '65535']) {
    configure({ SCHOOL_LIVE_NOTES: '1', SCHOOL_LIVE_PORT: port });
    assert.deepEqual(await config.rewrites(), expectedRoutes(noteRoutes, Number(port)));
  }
  for (const port of ['', '0', '-1', '65536', '32.11', '3e3', ' 3211', 'example.org:3211', '3211/path']) {
    configure({ SCHOOL_LIVE_AI: '1', SCHOOL_LIVE_PORT: port });
    await assert.rejects(config.rewrites(), /SCHOOL_LIVE_PORT must be an integer from 1 to 65535/);
  }
});
