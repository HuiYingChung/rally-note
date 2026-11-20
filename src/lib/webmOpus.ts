import { hasText, OPUS_RATE, opusPacketSamples, preSkipSamples } from './opusPackets';

// WebM recorder output is often a stream: Segment and Cluster can have unknown sizes
// and Info/Duration may be absent. Measure actual Opus blocks and their timestamps.
const SEGMENT = 0x18538067, INFO = 0x1549a966, TRACKS = 0x1654ae6b, CLUSTER = 0x1f43b675;
const levelOne = new Set([SEGMENT, INFO, TRACKS, CLUSTER, 0x114d9b74, 0x1c53bb6b, 0x1941a469, 0x1043a770, 0x1254c367]);

function valid(condition: boolean): asserts condition {
  if (!condition) throw new Error('Invalid or unsupported WebM recording');
}

function integer(bytes: Uint8Array, start: number, end: number): number {
  valid(start < end && end - start <= 8);
  let value = 0;
  for (let i = start; i < end; i++) value = value * 256 + bytes[i];
  valid(Number.isSafeInteger(value));
  return value;
}

function vint(bytes: Uint8Array, offset: number, end: number, isId = false) {
  const first = bytes[offset];
  const width = Math.clz32(first) - 23;
  valid(width >= 1 && width <= (isId ? 4 : 8) && offset + width <= end);
  const mask = (1 << (8 - width)) - 1;
  let value = isId ? first : first & mask;
  let unknown = !isId && value === mask;
  for (let i = offset + 1; i < offset + width; i++) {
    value = value * 256 + bytes[i];
    unknown = unknown && bytes[i] === 255;
  }
  valid(unknown || Number.isSafeInteger(value));
  return { value: unknown ? -1 : value, width };
}

interface Element { id: number; start: number; end: number; unknown: boolean }

function element(bytes: Uint8Array, offset: number, limit: number): Element {
  const id = vint(bytes, offset, limit, true);
  const size = vint(bytes, offset + id.width, limit);
  const start = offset + id.width + size.width;
  const unknown = size.value < 0;
  valid(!unknown || id.value === SEGMENT || id.value === CLUSTER);
  const end = unknown ? limit : start + size.value;
  valid(end <= limit);
  return { id: id.value, start, end, unknown };
}

function* children(bytes: Uint8Array, parent: Element): Generator<Element> {
  for (let p = parent.start; p < parent.end;) {
    const child = element(bytes, p, parent.end);
    yield child;
    p = child.end;
  }
}

function trackInfo(bytes: Uint8Array, tracks: Element) {
  let number = 0, kind = 0, opus = false, skip = -1, found = false;
  for (const entry of children(bytes, tracks)) {
    if (entry.id !== 0xae) continue;
    valid(!found); // A voice upload must contain a single audio track.
    found = true;
    for (const child of children(bytes, entry)) {
      if (child.id === 0xd7) number = integer(bytes, child.start, child.end);
      if (child.id === 0x83) kind = integer(bytes, child.start, child.end);
      if (child.id === 0x86) opus = child.end - child.start === 6 && hasText(bytes, child.start, 'A_OPUS');
      if (child.id === 0x63a2) skip = preSkipSamples(bytes.subarray(child.start, child.end));
      // Encoded or timestamp-scaled tracks need an actual decoder.
      valid(child.id !== 0x6d80 && child.id !== 0x23314f);
    }
  }
  valid(number > 0 && kind === 2 && opus && skip >= 0);
  return { number, skip };
}

// Each lace is a separate complete Opus packet. Matroska supports fixed, Xiph,
// and EBML lacing in addition to the usual one packet per SimpleBlock.
function lacedSamples(bytes: Uint8Array, pos: number, end: number, lace: number): number {
  if (lace === 0) return opusPacketSamples(bytes, pos, end - pos);
  valid(pos < end);
  const count = bytes[pos++] + 1;
  valid(count >= 2);
  const sizes: number[] = [];
  let declared = 0;
  for (let i = 0; i < count - 1; i++) {
    let size = 0;
    if (lace === 2) {
      size = (end - pos) / count;
    } else if (lace === 1) {
      let part: number;
      do {
        valid(pos < end);
        part = bytes[pos++];
        size += part;
      } while (part === 255);
    } else {
      const encoded = vint(bytes, pos, end);
      pos += encoded.width;
      valid(encoded.value >= 0);
      const bias = (2 ** (7 * encoded.width) - 2) / 2;
      size = i === 0 ? encoded.value : sizes[i - 1] + encoded.value - bias;
    }
    valid(Number.isSafeInteger(size) && size > 0);
    sizes.push(size);
    declared += size;
  }
  sizes.push(end - pos - declared);
  let samples = 0;
  for (const size of sizes) {
    valid(size > 0 && pos + size <= end);
    samples += opusPacketSamples(bytes, pos, size);
    pos += size;
  }
  return samples;
}

interface Timeline {
  track: number;
  scale: number;
  skip: number;
  decoded: number;
  first: number | null;
  end: number;
  padding: number;
}

function addBlock(bytes: Uint8Array, block: Element, ticks: number, paddingNs: number, time: Timeline) {
  const number = vint(bytes, block.start, block.end);
  const header = block.start + number.width;
  valid(number.value === time.track && header + 3 < block.end);
  const relative = (bytes[header] << 24 | bytes[header + 1] << 16) >> 16;
  const start = (ticks + relative) * (time.scale / 1e9) * OPUS_RATE;
  if (time.first === null) time.first = Math.min(0, start);
  const samples = lacedSamples(bytes, header + 3, block.end, (bytes[header + 2] >>> 1) & 3);
  valid(time.padding === 0); // End trimming applies only to the final audio block.
  time.padding = Math.round(paddingNs * OPUS_RATE / 1e9);
  valid(time.padding >= 0 && time.padding <= samples);
  time.decoded += samples;
  time.end = Math.max(time.end, start + samples - time.first);
}

function clusterEnd(bytes: Uint8Array, cluster: Element, time: Timeline): number {
  let p = cluster.start;
  let ticks: number | undefined;
  while (p < cluster.end) {
    const child = element(bytes, p, cluster.end);
    if (cluster.unknown && levelOne.has(child.id)) break;
    valid(!child.unknown);
    if (child.id === 0xe7) ticks = integer(bytes, child.start, child.end);
    if (child.id === 0xa3 || child.id === 0xa0) {
      valid(ticks !== undefined);
      if (child.id === 0xa3) {
        addBlock(bytes, child, ticks, 0, time);
      } else {
        let block: Element | undefined, padding = 0;
        for (const nested of children(bytes, child)) {
          if (nested.id === 0xa1) { valid(!block); block = nested; }
          if (nested.id === 0x75a2) {
            valid(bytes[nested.start] < 128); // Positive trailing DiscardPadding.
            padding = integer(bytes, nested.start, nested.end);
          }
        }
        valid(!!block);
        addBlock(bytes, block, ticks, padding, time);
      }
    }
    p = child.end;
  }
  return p;
}

export function webmOpusDuration(bytes: Uint8Array): number | null {
  const header = element(bytes, 0, bytes.length);
  valid(header.id === 0x1a45dfa3);
  let webm = false;
  for (const child of children(bytes, header)) {
    if (child.id === 0x4282) webm = child.end - child.start === 4 && hasText(bytes, child.start, 'webm');
  }
  valid(webm);
  const segment = element(bytes, header.end, bytes.length);
  valid(segment.id === SEGMENT && segment.end === bytes.length);
  const time: Timeline = { track: 0, skip: 0, scale: 1e6, first: null, end: 0, decoded: 0, padding: 0 };
  for (let pos = segment.start; pos < segment.end;) {
    const child = element(bytes, pos, segment.end);
    if (child.id === CLUSTER) {
      valid(time.track > 0);
      pos = clusterEnd(bytes, child, time);
      continue;
    }
    valid(!child.unknown && child.id !== SEGMENT);
    if (child.id === TRACKS) {
      valid(!time.track);
      const track = trackInfo(bytes, child);
      time.track = track.number;
      time.skip = track.skip;
    }
    if (child.id === INFO) {
      valid(!time.decoded);
      for (const field of children(bytes, child)) {
        if (field.id === 0x2ad7b1) time.scale = integer(bytes, field.start, field.end);
      }
      valid(time.scale > 0);
    }
    pos = child.end;
  }
  valid(time.decoded > 0);
  // Timestamp rounding is limited to a tick (capped at 1 ms); packet counts
  // establish the exact sample count for gapless recordings at the cutoff.
  const rounding = Math.min(48, time.scale * OPUS_RATE / 1e9);
  const samples = Math.max(time.decoded, time.end - rounding) - time.padding - time.skip;
  return samples > 0 ? samples / OPUS_RATE : null;
}
