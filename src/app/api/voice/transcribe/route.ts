import { ApiInputError, readBoundedBody } from '@/lib/api-input';
import { MAX_AUDIO_BYTES, MAX_AUDIO_SECONDS } from '@/lib/captureLimits';
import { extractAudioDuration, supportedAudioFormat } from '@/lib/audioDuration';
import { apiError } from '@/lib/api-error';
import { cachedLiveCall, audioFingerprint } from '@/lib/resultCache';
import { getSttConfig, sttContentType, transcribeWithWatsonStt } from '@/lib/ibmStt';


export async function POST(request: Request) {
  try {
    const contentType = request.headers.get('content-type') || '';
    const multipart = contentType.toLowerCase().startsWith('multipart/form-data');
    const bytes = await readBoundedBody(request, MAX_AUDIO_BYTES + (multipart ? 64 * 1024 : 0));
    let mime = contentType;
    let audioBytes: Uint8Array = bytes;
    let size = bytes.byteLength;
    if (multipart) {
      let data: FormData;
      try { data = await new Response(bytes, { headers: { 'content-type': contentType } }).formData(); }
      catch { throw new ApiInputError('Send a valid recording.'); }
      const audio = data.get('audio');
      if (!(audio instanceof Blob)) throw new ApiInputError('A recording is required.');
      mime = audio.type;
      size = audio.size;
      audioBytes = new Uint8Array(await audio.arrayBuffer());
    }
    if (!size) throw new ApiInputError('The recording is empty.');
    if (size > MAX_AUDIO_BYTES) throw new ApiInputError('The recording is too large.', 413);
    if (!supportedAudioFormat(mime)) throw new ApiInputError('This recording format is unsupported.', 415);

    // Duration check: verify actual audio duration before reserving quota or contacting IBM.
    const duration = extractAudioDuration(audioBytes, mime);
    if (duration === null) {
      // Cannot determine duration — reject to prevent unknown-length uploads
      throw new ApiInputError('The recording duration could not be verified. Record a shorter clip or type your notes.', 400);
    }
    if (duration > MAX_AUDIO_SECONDS) {
      return Response.json(
        { error: { code: 'AUDIO_TOO_LONG', message: `The recording is over ${MAX_AUDIO_SECONDS} seconds. Record a shorter clip or type your notes.`, retryable: false } },
        { status: 400 },
      );
    }

    const mode = process.env.APP_AI_MODE ?? 'fixture';
    if (mode === 'fixture') {
      return Response.json({
        transcript: 'I practiced doubles defence today. My coach said I need to stay beside my partner.',
        fixture: true
      });
    }

    getSttConfig();
    const transcript = await cachedLiveCall(request, 'transcribe', [sttContentType(mime).split(';')[0], audioFingerprint(audioBytes)],
      () => transcribeWithWatsonStt(audioBytes, mime));
    return Response.json(transcript.trim() ? { transcript } : { transcript: '', silence: true });
  } catch (error) { return apiError(error); }
}
