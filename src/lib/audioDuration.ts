import { oggOpusDuration } from './opusPackets';
import { wavDuration } from './pcmWav';
import { webmOpusDuration } from './webmOpus';

/** Only advertise containers we can measure and send directly to Speech to Text. */
export function supportedAudioFormat(mime: string): boolean {
  const [base, ...parameters] = mime.toLowerCase().split(';').map(part => part.trim());
  if (base === 'audio/wav' || base === 'audio/x-wav') return true;
  if (base !== 'audio/ogg' && base !== 'audio/webm') return false;
  const codecParameters = parameters.filter(part => /^codecs?\s*=/.test(part));
  return codecParameters.every(part => /^codecs?\s*=\s*(?:"opus"|opus)$/.test(part));
}

/** Measure the encoded audio, independently of any client-supplied duration. */
export function extractAudioDuration(bytes: Uint8Array, mime: string): number | null {
  if (!supportedAudioFormat(mime) || !bytes.length) return null;
  try {
    const base = mime.split(';')[0].trim().toLowerCase();
    if (base === 'audio/webm') return webmOpusDuration(bytes);
    if (base === 'audio/ogg') return oggOpusDuration(bytes);
    return wavDuration(bytes);
  } catch {
    return null;
  }
}
