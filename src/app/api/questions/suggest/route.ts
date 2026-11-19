import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const mode = process.env.APP_AI_MODE ?? 'fixture';
    if (mode === 'fixture') {
      return NextResponse.json({
        suggestion: 'What formation should we use when both of us are on the defensive side?',
      });
    }
    return NextResponse.json({ error: { code: 'NOT_CONFIGURED', message: 'Live suggestions not configured.', retryable: false } }, { status: 503 });
  } catch {
    return NextResponse.json({ error: { code: 'SERVER_ERROR', message: 'Internal server error', retryable: true } }, { status: 500 });
  }
}
