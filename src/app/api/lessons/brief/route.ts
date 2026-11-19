import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const noteExcerpts: Array<{ id: string; text: string }> = body?.noteExcerpts ?? [];
    const mode = process.env.APP_AI_MODE ?? 'fixture';

    if (mode === 'fixture') {
      if (noteExcerpts.length === 0) {
        return NextResponse.json({
          focus: 'Focus on consolidating your recent practice. No supporting notes found.',
          sourceNoteIds: [],
        });
      }

      // Check if the notes are about doubles defence
      const doublesNotes = noteExcerpts.filter(n =>
        n.text.toLowerCase().includes('double') ||
        n.text.toLowerCase().includes('partner') ||
        n.text.toLowerCase().includes('lift') ||
        n.text.toLowerCase().includes('defence')
      );

      const sourceNoteIds = (doublesNotes.length > 0 ? doublesNotes : noteExcerpts.slice(0, 2)).map(n => n.id);

      return NextResponse.json({
        focus:
          'Focus on doubles defensive positioning. Practice moving to a side-by-side formation immediately after lifting from the net. ' +
          'This directly addresses the pattern noted in your recent sessions.',
        sourceNoteIds,
      });
    }

    return NextResponse.json({ error: { code: 'NOT_CONFIGURED', message: 'Live brief generation not configured.', retryable: false } }, { status: 503 });
  } catch {
    return NextResponse.json({ error: { code: 'SERVER_ERROR', message: 'Internal server error', retryable: true } }, { status: 500 });
  }
}
