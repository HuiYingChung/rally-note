import { NextRequest, NextResponse } from 'next/server';

// Embedded knowledge cards for server-side lookup (Phase 1 fixture)
const CARDS = [
  {
    id: 'topic-doublesdefence',
    title: 'Doubles defensive formation',
    aliases: ['doubles defence', 'doubles defense', 'defensive formation', 'side by side', 'side-by-side'],
    passage:
      'In doubles, when defending, both players should adopt a side-by-side formation. ' +
      'This means standing level with your partner across the width of the court, ' +
      'rather than one in front of the other. The side-by-side position allows each player to cover their half of the court effectively.',
    attribution: 'UGA PEDB Program, "Strategies," Ch.1 – Badminton, Doubles. Licensed under CC BY 4.0.',
    license: 'CC BY 4.0',
    sourceUrl: 'https://open.online.uga.edu/badminton/chapter/strategies/',
    furtherReadingUrl:
      'https://www.badminton.org.au/wp-content/uploads/2022/11/2.-BWF-ST-Lesson-Plans_Inclusivity_ENGLISH.pdf#page=106',
  },
];

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const text: string = body?.text ?? '';
    const topicIds: string[] = body?.topicIds ?? [];
    if (!text.trim()) {
      return NextResponse.json({ error: { code: 'INVALID_INPUT', message: 'text is required', retryable: false } }, { status: 400 });
    }

    const mode = process.env.APP_AI_MODE ?? 'fixture';
    if (mode === 'fixture') {
      const lower = text.toLowerCase();
      // Check if the note references doubles defence
      const matchesDoubles =
        topicIds.includes('topic-doublesdefence') ||
        CARDS[0].aliases.some(a => lower.includes(a));

      if (matchesDoubles) {
        const card = CARDS[0];
        return NextResponse.json({
          outcome: 'match',
          cardId: card.id,
          title: card.title,
          explanation:
            'Your note relates to doubles defensive formation. When defending in doubles, players should stand side by side across the court.',
          passage: card.passage,
          attribution: card.attribution,
          license: card.license,
          sourceUrl: card.sourceUrl,
          furtherReadingUrl: card.furtherReadingUrl,
        });
      }

      // Oct 30 short serve note — no match by design
      return NextResponse.json({ outcome: 'no_match' });
    }

    return NextResponse.json({ error: { code: 'NOT_CONFIGURED', message: 'Live knowledge search not configured.', retryable: false } }, { status: 503 });
  } catch {
    return NextResponse.json({ error: { code: 'SERVER_ERROR', message: 'Internal server error', retryable: true } }, { status: 500 });
  }
}
