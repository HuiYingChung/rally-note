// A verbatim quote is coach feedback only when the source also identifies its speaker.
const coachStatement = /^(?:(?:(?:my|our|the)\s+)?coach(?:es)?\s+(?:said|says|asked|told|reminded|suggested|advised|recommended|instructed)\b|coach (?:reminders?|feedback)\s*:|(?:我的|我們的|我们的)?教[練练](?:告訴我|告诉我|跟我說|跟我说|說|说|提醒|建議|建议|要求|指示)|教[練练](?:回饋|反馈|建議|建议)[：:])/iu;
const otherVoice = /(?:[,;，；]\s*(?=(?:I|we|my|our)\b|我)|\s+(?:but|while|and|although|because)\s+(?=(?:(?:then|later)\s+)?(?:I|we|my|our)\b)|(?:但(?:是)?|不過|不过|而|所以)(?=我))/iu;
const negation = /\b(?:not|never|no|without)\b|n['’]t\b|[不未沒没勿別别]/iu;

export function reportSentences(text: string): string[] {
  return text.trim().split(/\n+|(?<=[.!?。！？])\s*/u).map(s => s.trim()).filter(Boolean);
}

export function isReportedFeedback(sentence: string): boolean {
  return coachStatement.test(sentence) && !otherVoice.test(sentence);
}

function normalized(text: string): string {
  return text.normalize('NFC').replace(/\s+/g, ' ').toLowerCase().trim();
}

export function classifyFeedback(text: string, quotes: string[]) {
  const sentences = reportSentences(text);
  const feedback = new Set<string>();
  const observations = new Set<string>();
  for (const quote of quotes) {
    const needle = normalized(quote);
    const sources = sentences.filter(sentence => normalized(sentence).includes(needle));
    if (sources.length && sources.every(isReportedFeedback)) {
      // A shortened quote could drop an instruction's negation (for example, “do not lift”).
      if (sources.length > 1 || negation.test(sources[0])) {
        for (const source of sources) feedback.add(source);
      } else {
        feedback.add(quote.trim());
      }
    } else {
      // Preserve the complete learner statement, including any qualification or negation.
      for (const sentence of sources.length ? sources : [quote]) observations.add(sentence.trim());
    }
  }
  return { feedback: [...feedback], observations: [...observations] };
}
