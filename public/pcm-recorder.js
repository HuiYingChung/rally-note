// This AudioWorklet runs on the browser's audio thread. It sends one local PCM
// buffer when the user stops or the limit is reached, even in a background tab.
class PcmRecorder extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.rate = Math.min(16000, sampleRate);
    this.samples = new Int16Array(this.rate * options.processorOptions.maxSeconds);
    this.written = 0;
    this.phase = 0;
    this.sum = 0;
    this.count = 0;
    this.done = false;
    this.port.onmessage = ({ data }) => { if (data === 'stop') this.finish(); };
  }

  finish() {
    if (this.done) return;
    this.done = true;
    const samples = this.samples.subarray(0, this.written);
    this.port.postMessage({ rate: this.rate, samples }, [this.samples.buffer]);
  }

  process(inputs) {
    if (this.done) return false;
    const channel = inputs[0][0];
    if (!channel) return true;
    for (const value of channel) {
      this.sum += value;
      this.count++;
      this.phase += this.rate;
      if (this.phase < sampleRate) continue;
      this.phase -= sampleRate;
      const sample = Math.max(-1, Math.min(1, this.sum / this.count));
      this.samples[this.written++] = Math.round(sample * (sample < 0 ? 32768 : 32767));
      this.sum = 0;
      this.count = 0;
      if (this.written === this.samples.length) { this.finish(); return false; }
    }
    return true;
  }
}
registerProcessor('rally-note-pcm', PcmRecorder);
