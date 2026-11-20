'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { extractAudioDuration, supportedAudioFormat } = require('../src/lib/audioDuration');
const { makeWebmWithDuration, makeOggWithDuration } = require('./opus-fixtures.cjs');

test('browser-style WebM measures Opus blocks across unknown-sized clusters without a duration tag', () => {
  const clip = makeWebmWithDuration(60, { declaredSeconds: null, streaming: true });
  assert.equal(extractAudioDuration(clip, 'audio/webm;codecs=opus'), 60);
});

test('WebM duration tracks the audio independently of an inaccurate container estimate', () => {
  assert.equal(extractAudioDuration(makeWebmWithDuration(60.02, { declaredSeconds: 59 }), 'audio/webm'), 60.02);
  assert.equal(extractAudioDuration(makeWebmWithDuration(0.1).subarray(0, -2), 'audio/webm'), null);
  assert.equal(extractAudioDuration(makeWebmWithDuration(0), 'audio/webm'), null);
});

test('Ogg clock uses completed Opus packets on consecutive pages', () => {
  for (const duration of [0.2, 59.98, 60, 60.02]) {
    assert.equal(extractAudioDuration(makeOggWithDuration(duration), 'audio/ogg;codecs=opus'), duration);
  }
  assert.equal(extractAudioDuration(makeOggWithDuration(0.2).subarray(0, -4), 'audio/ogg'), null);
});

test('only measured speech-compatible formats are advertised', () => {
  assert.equal(supportedAudioFormat('audio/ogg; codecs="opus"'), true);
  assert.equal(supportedAudioFormat('audio/webm;codecs=vorbis'), false);
  assert.equal(supportedAudioFormat('video/webm'), false);
});
