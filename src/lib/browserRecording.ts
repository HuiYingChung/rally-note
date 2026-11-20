import { encodePcmWav } from './pcmWav';

/** Capture one buffered clip; the worklet enforces the maximum in audio frames. */
export async function startPcmRecorder(
  context: AudioContext, stream: MediaStream, maxSeconds: number, signal: AbortSignal,
  onClip: (clip: Blob) => void, onError: () => void,
): Promise<() => void> {
  await context.audioWorklet.addModule('/pcm-recorder.js');
  signal.throwIfAborted();
  const input = context.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(context, 'rally-note-pcm', {
    channelCount: 1, channelCountMode: 'explicit', outputChannelCount: [1],
    processorOptions: { maxSeconds },
  });
  let ended = false;
  let stopping = false;
  function stop() {
    if (ended || stopping) return;
    stopping = true;
    node.port.postMessage('stop');
  }
  function teardown() {
    if (ended) return;
    ended = true;
    signal.removeEventListener('abort', teardown);
    stream.getAudioTracks().forEach(track => track.removeEventListener('ended', stop));
    node.onprocessorerror = null;
    node.port.onmessage = null;
    node.port.close();
    input.disconnect();
    node.disconnect();
  }
  signal.addEventListener('abort', teardown, { once: true });
  stream.getAudioTracks().forEach(track => track.addEventListener('ended', stop, { once: true }));
  node.onprocessorerror = () => { teardown(); onError(); };
  node.port.onmessage = ({ data }: MessageEvent<{ rate: number; samples: Int16Array }>) => {
    if (ended) return;
    teardown();
    if (!data.samples.length) { onError(); return; }
    onClip(new Blob([encodePcmWav(data.samples, data.rate)], { type: 'audio/wav' }));
  };
  try {
    input.connect(node);
    // The capture processor outputs silence. Staying connected keeps the audio graph active.
    node.connect(context.destination);
  } catch (error) { teardown(); throw error; }
  return stop;
}
