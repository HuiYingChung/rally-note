/** Opus packet framing uses a 48 kHz clock, independently of the microphone sample rate (RFC 6716, §3). */
export const OPUS_RATE = 48_000;

function requireAudio(condition: boolean): void {
  if (!condition) throw new Error('Invalid or unsupported Opus recording');
}

export function hasText(bytes: Uint8Array, start: number, text: string): boolean {
  if (start < 0 || start + text.length > bytes.length) return false;
  for (let i = 0; i < text.length; i++) {
    if (bytes[start + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

export function preSkipSamples(header: Uint8Array): number {
  requireAudio(header.length >= 19 && hasText(header, 0, 'OpusHead') && header[8] === 1);
  requireAudio((header[9] === 1 || header[9] === 2) && header[18] === 0);
  return header[10] + 256 * header[11];
}

export function opusPacketSamples(bytes: Uint8Array, start: number, length: number): number {
  requireAudio(length >= 1 && start >= 0 && start < bytes.length);
  const config = bytes[start] >>> 3;
  const samplesPerFrame = config < 12 ? [480, 960, 1920, 2880][config % 4]
    : config < 16 ? [480, 960][config % 2] : [120, 240, 480, 960][config % 4];
  const code = bytes[start] & 3;
  if (code === 3) requireAudio(length >= 2 && start + 1 < bytes.length);
  const frames = code === 0 ? 1 : code === 3 ? bytes[start + 1] & 63 : 2;
  const samples = samplesPerFrame * frames;
  requireAudio(samples > 0 && samples <= 5760);
  return samples;
}

/** Rebuild packet boundaries even when pages split a packet. Count the audio samples
 * and corroborate the final playback granule with that count (RFC 7845, §4). */
export function oggOpusDuration(bytes: Uint8Array): number | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const prefix = new Uint8Array(19);
  let serial = 0, sequence = 0, packets = 0, length = 0;
  let preSkip = 0, decoded = 0, lastPacketSamples = 0;
  for (let pos = 0; pos < bytes.length; ) {
    requireAudio(pos + 27 <= bytes.length && hasText(bytes, pos, 'OggS') && bytes[pos + 4] === 0);
    const flags = bytes[pos + 5];
    if (sequence === 0) serial = view.getUint32(pos + 14, true);
    requireAudio(view.getUint32(pos + 14, true) === serial && view.getUint32(pos + 18, true) === sequence);
    requireAudio(Boolean(flags & 2) === (sequence === 0) && Boolean(flags & 1) === (length > 0));
    sequence++;
    const segments = bytes[pos + 26];
    let body = pos + 27 + segments;
    requireAudio(body <= bytes.length);
    for (let i = 0; i < segments; i++) {
      const size = bytes[pos + 27 + i];
      requireAudio(body + size <= bytes.length);
      const copy = Math.min(size, prefix.length - Math.min(length, prefix.length));
      if (copy) prefix.set(bytes.subarray(body, body + copy), length);
      body += size;
      length += size;
      if (size === 255) continue;
      if (packets === 0) {
        requireAudio(length >= 19);
        preSkip = preSkipSamples(prefix);
      } else if (packets === 1) {
        requireAudio(length >= 16 && hasText(prefix, 0, 'OpusTags'));
      } else {
        lastPacketSamples = opusPacketSamples(prefix, 0, length);
        decoded += lastPacketSamples;
      }
      packets++;
      length = 0;
    }
    if (flags & 4) {
      requireAudio(body === bytes.length && length === 0 && packets > 2);
      const granule = view.getUint32(pos + 6, true) + view.getUint32(pos + 10, true) * 2 ** 32;
      requireAudio(granule > preSkip && granule <= decoded && decoded - granule <= lastPacketSamples);
      return (granule - preSkip) / OPUS_RATE;
    }
    pos = body;
  }
  return null;
}
