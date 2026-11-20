export const REFLECTION_GREETING = "Hi! What's one moment from this lesson you'd like to talk through?";
export const MAX_REFLECTION_ROUNDS = 3;

function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+|[\r\n]+/u).map(sentence => sentence.trim()).filter(Boolean);
}

/** Check only exact sentences the learner supplied in both the note and the opening share. */
export function repeatsOpeningSentence(draft: string, existingText: string, openingShare: string): boolean {
  const existing = sentences(existingText);
  const opening = sentences(openingShare);
  const generated = sentences(draft);
  for (const sentence of new Set(existing)) {
    if (!opening.includes(sentence)) continue;
    const countIn = (parts: string[]) => parts.filter(part => part === sentence).length;
    if (countIn(generated) > Math.max(countIn(existing), countIn(opening))) return true;
  }
  return false;
}

/** Preserve the learner's wording when the chat repeats or expands their existing note. */
export function mergeLearnerContributions(existingText: string, learnerParts: string[]): string {
  let existing = existingText.trim();
  const shares = learnerParts.map(part => part.trim()).filter(Boolean);
  const opening = shares[0];
  if (existing && opening?.startsWith(existing) && /^[\s.,!?:;]/u.test(opening.slice(existing.length))) {
    // The learner used the whole note as the start of their opening share.
    existing = opening;
  }

  const seen = new Set(sentences(existing));
  const additions: string[] = [];
  for (const share of shares) {
    const parts = sentences(share);
    const newParts = parts.filter(sentence => !seen.has(sentence));
    if (newParts.length) additions.push(newParts.length === parts.length ? share : newParts.join(' '));
    parts.forEach(sentence => seen.add(sentence));
  }
  return [existing, additions.join(' ')].filter(Boolean).join('\n\n');
}
