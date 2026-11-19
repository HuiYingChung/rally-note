import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const mode = process.env.APP_AI_MODE ?? 'fixture';
    if (mode === 'fixture') {
      // Fixture transcript for any audio
      return NextResponse.json({
        transcript: 'I practiced doubles defence today. My coach said I need to stay beside my partner and not drift back.',
      });
    }
    return NextResponse.json({ error: { code: 'NOT_CONFIGURED', message: 'Live speech-to-text not configured.', retryable: false } }, { status: 503 });
  } catch {
    return NextResponse.json({ error: { code: 'SERVER_ERROR', message: 'Internal server error', retryable: true } }, { status: 500 });
  }
}
