import { NextRequest, NextResponse } from 'next/server';

const SUPPORTED_QUESTIONS = [
  'what formation does the source recommend when defending in doubles',
  'side by side',
  'doubles formation',
  'defensive formation',
];

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const question: string = body?.question ?? '';
    if (!question.trim()) {
      return NextResponse.json({ error: { code: 'INVALID_INPUT', message: 'question is required', retryable: false } }, { status: 400 });
    }

    const mode = process.env.APP_AI_MODE ?? 'fixture';
    if (mode === 'fixture') {
      const lower = question.toLowerCase();
      const isSupported = SUPPORTED_QUESTIONS.some(q => lower.includes(q));

      // "After I lift cross-court, how do we decide who covers the middle?" → no match
      const isSpecificNoMatch =
        lower.includes('cross-court') || lower.includes('who covers') || lower.includes('middle');

      if (!isSpecificNoMatch && isSupported) {
        return NextResponse.json({
          outcome: 'supported',
          answer:
            'According to UGA PEDB Program (Strategies, Ch.1), when defending in doubles, both players should adopt a side-by-side formation across the width of the court.',
          citations: [
            {
              sourceUrl: 'https://open.online.uga.edu/badminton/chapter/strategies/',
              title: 'UGA PEDB Program, Strategies Ch.1 – Badminton, Doubles',
              license: 'CC BY 4.0',
            },
          ],
        });
      }

      return NextResponse.json({ outcome: 'insufficient_evidence' });
    }

    return NextResponse.json({ error: { code: 'NOT_CONFIGURED', message: 'Live knowledge check not configured.', retryable: false } }, { status: 503 });
  } catch {
    return NextResponse.json({ error: { code: 'SERVER_ERROR', message: 'Internal server error', retryable: true } }, { status: 500 });
  }
}
