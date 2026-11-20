import {
  getIbmIamToken, IbmConfigError, IbmServiceError, isRecord, postIbmJson, serviceBaseUrl, type BeforeDispatch,
} from './ibmCloud';
import { reserveProviderAttempt } from './rateLimiter';

export { IbmConfigError as SttConfigError, IbmServiceError as SttError };

export function sttContentType(mime: string): string {
  const [base, ...params] = mime.toLowerCase().split(';').map(value => value.trim());
  if (['audio/wav', 'audio/x-wav'].includes(base)) return 'audio/wav';
  if (base === 'audio/flac') return base;
  if (base === 'audio/webm' || base === 'audio/ogg') {
    const codecField = params.find(value => /^codecs\s*=/.test(value));
    if (!codecField) return base; // IBM detects the codec in the container.
    const codec = codecField.split('=')[1].trim().replace(/^"(.*)"$/, '$1');
    if (codec === 'opus' || codec === 'vorbis') return `${base};codecs=${codec}`;
  }
  throw new IbmServiceError('This recording format is unsupported. Type your notes or record in a supported format.');
}

export function getSttConfig() {
  const apiKey = process.env.IBM_STT_APIKEY?.trim();
  if (!apiKey) throw new IbmConfigError('Configure IBM_STT_APIKEY for your speech service.');
  return { apiKey, baseUrl: serviceBaseUrl(process.env.IBM_STT_URL, 'IBM_STT_URL'),
    model: process.env.IBM_STT_MODEL?.trim() || undefined };
}

export async function transcribeWithWatsonStt(audioBytes: Uint8Array, mimeType: string,
  beforeDispatch: BeforeDispatch = reserveProviderAttempt): Promise<string> {
  const { apiKey, baseUrl, model } = getSttConfig();
  const url = new URL(baseUrl + '/v1/recognize');
  // A blank setting lets IBM use the instance's default recognition model.
  if (model) url.searchParams.set('model', model);
  const contentType = sttContentType(mimeType);
  if (!audioBytes.length) throw new IbmServiceError('The recording is empty.');
  const token = await getIbmIamToken(apiKey);
  const body = new Blob([new Uint8Array(audioBytes)], { type: contentType });
  await beforeDispatch();
  const result = await postIbmJson('IBM Speech to Text', url.href,
    { Authorization: 'Bearer ' + token, 'Content-Type': contentType, Accept: 'application/json' }, body, 30_000);
  if (!isRecord(result) || !Array.isArray(result.results)) {
    throw new IbmServiceError('IBM Speech to Text returned invalid recognition results.');
  }
  return result.results.map((item: unknown) => {
    if (!isRecord(item) || !Array.isArray(item.alternatives) || !isRecord(item.alternatives[0]) ||
        typeof item.alternatives[0].transcript !== 'string') {
      throw new IbmServiceError('IBM Speech to Text returned an invalid transcript.');
    }
    return item.alternatives[0].transcript.trim();
  }).filter(Boolean).join(' ');
}
