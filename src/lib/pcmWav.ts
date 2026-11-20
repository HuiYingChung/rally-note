/** The recorder writes uncompressed, little-endian PCM. Measure frames from the data,
 * never from a client-provided duration or the header's average bytes per second. */
export function wavDuration(bytes: Uint8Array): number | null {
  if (bytes.length < 44) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at: number) => view.getUint32(at, false);
  if (tag(0) !== 0x52494646 || tag(8) !== 0x57415645 ||
      view.getUint32(4, true) !== bytes.length - 8) return null;

  let rate = 0, frameSize = 0, dataSize = 0, offset = 12;
  while (offset + 8 <= bytes.length) {
    const id = tag(offset), size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (size > bytes.length - body) return null;
    if (id === 0x666d7420) { // fmt
      if (rate || size < 16 || view.getUint16(body, true) !== 1) return null;
      const channels = view.getUint16(body + 2, true);
      rate = view.getUint32(body + 4, true);
      frameSize = view.getUint16(body + 12, true);
      const bits = view.getUint16(body + 14, true);
      if (!channels || channels > 8 || rate < 8000 || rate > 192000 ||
          ![8, 16, 24, 32].includes(bits) || frameSize !== channels * bits / 8 ||
          view.getUint32(body + 8, true) !== rate * frameSize) return null;
    } else if (id === 0x64617461) { // data
      if (!frameSize || dataSize || !size || size % frameSize) return null;
      dataSize = size;
    }
    offset = body + size + size % 2;
  }
  return offset === bytes.length && dataSize && rate ? dataSize / frameSize / rate : null;
}

export function encodePcmWav(samples: Int16Array, sampleRate: number): ArrayBuffer {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  view.setUint32(0, 0x52494646); // RIFF
  view.setUint32(4, buffer.byteLength - 8, true);
  view.setUint32(8, 0x57415645); // WAVE
  view.setUint32(12, 0x666d7420); // fmt
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(36, 0x64617461); // data
  view.setUint32(40, samples.byteLength, true);
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, samples[i], true);
  return buffer;
}
