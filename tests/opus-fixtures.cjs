'use strict';

// One ordinary 20-ms Opus silence packet, repeated in a mono browser-style stream.
// The sample clock comes from the packets. Optional Info/Duration is independent.
const silence = Buffer.from([0xf8, 0xff, 0xfe]);
const opusHead = Buffer.from([...'OpusHead'].map(c => c.charCodeAt(0)).concat([
  1, 1, 0, 0, 0x80, 0xbb, 0, 0, 0, 0, 0,
]));

function unsigned(value) {
  const bytes = [];
  do { bytes.unshift(value % 256); value = Math.floor(value / 256); } while (value);
  return Buffer.from(bytes);
}

function sizeVint(length) {
  let width = 1;
  while (length >= 2 ** (width * 7) - 1) width++;
  const bytes = Buffer.alloc(width);
  bytes.writeUIntBE(length, 0, width);
  bytes[0] |= 1 << (8 - width);
  return bytes;
}

function element(id, contents, streaming = false) {
  const bytes = Buffer.isBuffer(contents) ? contents : Buffer.concat(contents);
  const size = streaming ? Buffer.from([1, 255, 255, 255, 255, 255, 255, 255]) : sizeVint(bytes.length);
  return Buffer.concat([unsigned(id), size, bytes]);
}

function makeWebmWithDuration(seconds, { declaredSeconds = seconds, streaming = false } = {}) {
  const count = Math.round(seconds * 50);
  const header = element(0x1a45dfa3, [
    element(0x4286, unsigned(1)), element(0x42f7, unsigned(1)),
    element(0x42f2, unsigned(4)), element(0x42f3, unsigned(8)),
    element(0x4282, Buffer.from('webm')), element(0x4287, unsigned(4)), element(0x4285, unsigned(2)),
  ]);
  const info = [element(0x2ad7b1, unsigned(1_000_000)),
    element(0x4d80, Buffer.from('RallyNote')), element(0x5741, Buffer.from('RallyNote'))];
  if (declaredSeconds !== null) {
    const duration = Buffer.alloc(8);
    duration.writeDoubleBE(declaredSeconds * 1000);
    info.push(element(0x4489, duration));
  }
  const hz = Buffer.alloc(8); hz.writeDoubleBE(48000);
  const entry = element(0xae, [
    element(0xd7, unsigned(1)), element(0x73c5, unsigned(1)), element(0x83, unsigned(2)),
    element(0x86, Buffer.from('A_OPUS')), element(0x63a2, opusHead),
    element(0x56aa, unsigned(0)), element(0x56bb, unsigned(80000000)),
    element(0xe1, [element(0xb5, hz), element(0x9f, unsigned(1))]),
  ]);
  const payload = [element(0x1549a966, info), element(0x1654ae6b, [entry])];
  for (let first = 0; first < count; first += 1000) {
    const blocks = [element(0xe7, unsigned(first * 20))];
    for (let i = first; i < Math.min(count, first + 1000); i++) {
      const prefix = Buffer.from([0x81, 0, 0, 0x80]);
      prefix.writeInt16BE((i - first) * 20, 1);
      blocks.push(element(0xa3, [prefix, silence]));
    }
    payload.push(element(0x1f43b675, blocks, streaming));
  }
  return Buffer.concat([header, element(0x18538067, payload, streaming)]);
}

function oggPage(seq, flags, granule, packets) {
  const head = Buffer.alloc(27);
  head.write('OggS'); head[5] = flags; head.writeUInt32LE(granule, 6);
  head.writeUInt32LE(91, 14); head.writeUInt32LE(seq, 18); head[26] = packets.length;
  const page = Buffer.concat([head, Buffer.from(packets.map(p => p.length)), ...packets]);
  let crc = 0;
  for (const byte of page) {
    crc ^= byte << 24;
    for (let bit = 0; bit < 8; bit++) crc = (crc << 1) ^ (crc & 0x80000000 ? 0x04c11db7 : 0);
  }
  page.writeUInt32LE(crc >>> 0, 22);
  return page;
}

function makeOggWithDuration(seconds) {
  const count = Math.round(seconds * 50);
  const pages = [oggPage(0, 2, 0, [opusHead]), oggPage(1, 0, 0, [Buffer.concat([Buffer.from('OpusTags'), Buffer.alloc(8)])])];
  for (let first = 0; first < count; first += 250) {
    const end = Math.min(count, first + 250);
    pages.push(oggPage(pages.length, end === count ? 4 : 0, end * 960, Array(end - first).fill(silence)));
  }
  return Buffer.concat(pages);
}

module.exports = { makeWebmWithDuration, makeOggWithDuration };
