const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { MAX_AUDIO_SECONDS } = require('../src/lib/captureLimits');
const { encodePcmWav, wavDuration } = require('../src/lib/pcmWav');
const { extractAudioDuration } = require('../src/lib/audioDuration');

const worklet = fs.readFileSync(path.join(__dirname, '../public/pcm-recorder.js'), 'utf8');
function audioClock(sampleRate) {
  const messages = [];
  let Processor;
  vm.runInNewContext(worklet, {
    sampleRate,
    AudioWorkletProcessor: class { constructor() { this.port = { postMessage: result => messages.push(result) }; } },
    registerProcessor: (name, Type) => { assert.equal(name, 'rally-note-pcm'); Processor = Type; },
  });
  const instance = new Processor({ processorOptions: { maxSeconds: MAX_AUDIO_SECONDS } });
  const chunk = new Float32Array(128).fill(0.125);
  return {
    run(frames) {
      for (let start = 0; start < frames; start += 128) {
        if (!instance.process([[chunk.subarray(0, Math.min(128, frames - start))]])) break;
      }
    },
    stop() { instance.port.onmessage({ data: 'stop' }); },
    clips() { return messages.map(({ samples, rate }) => new Uint8Array(encodePcmWav(samples, rate))); },
  };
}

test('a manual early stop emits one complete PCM clip regardless of repeated Stop', () => {
  const clock = audioClock(44100);
  clock.run(44100 * 2);
  clock.stop(); clock.stop(); clock.run(128);
  const clips = clock.clips();
  assert.equal(clips.length, 1);
  assert.equal(wavDuration(clips[0]), 2);
  assert.ok(clips[0].subarray(44).some(value => value !== 0));
});

test('the audio clock and a simultaneous manual Stop emit exactly one minute and one clip', () => {
  for (const rate of [16000, 44100, 48000]) {
    const clock = audioClock(rate);
    clock.run(rate * MAX_AUDIO_SECONDS);
    clock.stop(); clock.run(rate); clock.stop();
    const clips = clock.clips();
    assert.equal(clips.length, 1);
    assert.equal(extractAudioDuration(clips[0], 'audio/wav'), MAX_AUDIO_SECONDS);
  }
});

test('PCM duration is measured from full frames and rejects inconsistent or truncated WAV', () => {
  const bytes = new Uint8Array(encodePcmWav(new Int16Array(16001), 16000));
  assert.equal(wavDuration(bytes), 16001 / 16000);
  assert.equal(wavDuration(bytes.subarray(0, bytes.length - 2)), null);
  const incorrect = bytes.slice();
  new DataView(incorrect.buffer).setUint16(32, 1, true);
  assert.equal(wavDuration(incorrect), null);
});
