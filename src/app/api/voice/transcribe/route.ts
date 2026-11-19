import { ApiInputError, apiError, readBoundedBody, serviceUnavailable } from '@/lib/api-input';
import { MAX_AUDIO_BYTES } from '@/lib/captureLimits';

const formats = new Set(['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/wav', 'audio/x-wav', 'audio/flac']);

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get('content-type') || '';
    const multipart = contentType.toLowerCase().startsWith('multipart/form-data');
    const bytes = await readBoundedBody(request, MAX_AUDIO_BYTES + (multipart ? 64 * 1024 : 0));
    let mime = contentType;
    let size = bytes.byteLength;
    if (multipart) {
      let data: FormData;
      try { data = await new Response(bytes, { headers: { 'content-type': contentType } }).formData(); }
      catch { throw new ApiInputError('Send a valid recording.'); }
      const audio = data.get('audio');
      if (!(audio instanceof Blob)) throw new ApiInputError('A recording is required.');
      mime = audio.type;
      size = audio.size;
    }
    if (!size) throw new ApiInputError('The recording is empty.');
    if (size > MAX_AUDIO_BYTES) throw new ApiInputError('The recording is too large.', 413);
    if (!formats.has(mime.split(';')[0].toLowerCase().trim())) throw new ApiInputError('This recording format is unsupported.', 415);
    if ((process.env.APP_AI_MODE ?? 'fixture') !== 'fixture') return serviceUnavailable();
    return Response.json({
      transcript: 'I practiced doubles defence today. My coach said I need to stay beside my partner.',
      fixture: true
    });
  } catch (error) { return apiError(error); }
}
