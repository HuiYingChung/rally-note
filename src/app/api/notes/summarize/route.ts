import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const text: string = body?.text ?? '';
    if (!text.trim()) {
      return NextResponse.json({ error: { code: 'INVALID_INPUT', message: 'text is required', retryable: false } }, { status: 400 });
    }

    // Fixture mode: return deterministic structured summary
    const mode = process.env.APP_AI_MODE ?? 'fixture';
    if (mode === 'fixture') {
      const lower = text.toLowerCase();
      if (lower.includes('lift') || lower.includes('move back') || lower.includes('defence')) {
        return NextResponse.json({
          practiceTopics: ['Switching to defence after a lift', 'Side-by-side formation'],
          coachReminders: ['After the lift, move back beside your partner.'],
        });
      }
      if (lower.includes('short serve') || lower.includes('low') || lower.includes('net')) {
        return NextResponse.json({
          practiceTopics: ['Short serve trajectory'],
          coachReminders: ['Keep the shuttle as low as possible over the net.'],
        });
      }
      if (lower.includes('double') || lower.includes('partner') || lower.includes('side by side')) {
        return NextResponse.json({
          practiceTopics: ['Doubles defence positioning'],
          coachReminders: ['Play side by side with your partner in defence.'],
        });
      }
      return NextResponse.json({
        practiceTopics: ['Practice session'],
        coachReminders: [],
      });
    }

    // Live mode placeholder
    return NextResponse.json({ error: { code: 'NOT_CONFIGURED', message: 'Live AI mode not configured.', retryable: false } }, { status: 503 });
  } catch {
    return NextResponse.json({ error: { code: 'SERVER_ERROR', message: 'Internal server error', retryable: true } }, { status: 500 });
  }
}
