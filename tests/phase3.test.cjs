'use strict';
/**
 * Teaching library tests: card coverage, topic matching, net-shot differentiation,
 * note-to-card matching, insufficient-evidence cases, and error page structure.
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  reviewedTeachingCards,
  learningTopics,
  topicIdsForText,
  relatedCards,
  relatedConcept,
  checkCoachQuestion,
  suggestCoachQuestion,
} = require('../src/lib/knowledge');

const related = require('../src/app/api/knowledge/related/route');
const check   = require('../src/app/api/knowledge/check/route');

const post = async (handler, payload) => {
  const res = await handler.POST(new Request('http://localhost', { method: 'POST', body: JSON.stringify(payload) }));
  return { status: res.status, ...await res.json() };
};

// ─── 1. Card count and structure ──────────────────────────────────────────────

test('reviewedTeachingCards contains exactly 100 entries, all with required fields', () => {
  assert.equal(reviewedTeachingCards.length, 100);
  const ids = new Set();
  for (const card of reviewedTeachingCards) {
    assert.ok(card.id && typeof card.id === 'string', `card id missing: ${JSON.stringify(card)}`);
    assert.ok(card.title, `missing title on ${card.id}`);
    assert.ok(Array.isArray(card.aliases) && card.aliases.length > 0, `missing aliases on ${card.id}`);
    assert.ok(card.passage && card.passage.length > 20, `short passage on ${card.id}`);
    assert.ok(card.sourceAuthor, `missing sourceAuthor on ${card.id}`);
    assert.ok(card.sourceUrl, `missing sourceUrl on ${card.id}`);
    assert.ok(card.license, `missing license on ${card.id}`);
    assert.ok(card.attribution, `missing attribution on ${card.id}`);
    assert.ok(card.contentVersion, `missing contentVersion on ${card.id}`);
    assert.ok(card.reviewDate, `missing reviewDate on ${card.id}`);
    assert.ok(!ids.has(card.id), `duplicate card id: ${card.id}`);
    ids.add(card.id);
  }
});

test('the topic registry covers all cards and each category contains its allotted cards', () => {
  assert.equal(new Set(learningTopics.map(topic => topic.id)).size, learningTopics.length);
  const registered = new Set(learningTopics.map(topic => topic.id));
  const counts = {};
  for (const card of reviewedTeachingCards) {
    assert.ok(registered.has(card.id), card.id);
    assert.ok(card.appliesWhen.trim(), card.id);
    assert.ok(card.learnerQuestion.trim(), card.id);
    counts[card.category] = (counts[card.category] || 0) + 1;
  }
  assert.deepEqual(counts, { doubles: 15, forecourt: 11, rearcourt: 16, footwork: 12, service: 11, grip: 9, singles: 13, drills: 13 });
});

test('every published learner question resolves to its reviewed card', () => {
  for (const card of reviewedTeachingCards) {
    const result = checkCoachQuestion(card.learnerQuestion);
    assert.equal(result.outcome, 'supported', card.learnerQuestion);
    assert.equal(result.citations[0].cardId, card.id, card.learnerQuestion);
    assert.equal(result.answer, card.passage, card.learnerQuestion);
  }
  const card = reviewedTeachingCards.find(item => item.id === 'topic-gripchange');
  assert.equal(suggestCoachQuestion('I was slow changing grips between my forehand and backhand.'), card.learnerQuestion);
});

test('Traditional Chinese notes can discover every card and mixed-language chat notes keep their context', () => {
  for (const card of reviewedTeachingCards) {
    const aliases = card.aliases.filter(alias => /\p{Script=Han}/u.test(alias));
    assert.ok(aliases.length, card.id);
    for (const alias of aliases) {
      const note = '教練今天讓我練習' + alias + '，下一堂課再試。';
      assert.ok(relatedCards(note).some(match => match.id === card.id), alias);
    }
  }
  const chatNote = [
    'You: 雙打輪轉的時候，我不知道什麼時候可以從後場去前場',
    'AI tutor: Think about where your partner was as you moved forward. What did you notice about the space in front of you?',
    'You: 我注意到搭檔已經退到後場，前面有空間。',
  ].join('\n\n');
  assert.equal(relatedCards(chatNote)[0]?.id, 'topic-doublesrotation');
  assert.deepEqual(relatedCards('今天下雨，我晚到了十分鐘。'), []);
  assert.equal(checkCoachQuestion('雙打輪轉的時候要穿哪個牌子的鞋？').outcome, 'insufficient_evidence');
});

// Two English questions per card, including an independently worded question.

// Two question wordings per card ID → verified against expected card
const cardQuestions = [
  // Doubles positioning (12 cards × 2)
  ['topic-doublesdefence',    'What defensive formation should we use when defending in doubles?',
                               'Why do doubles partners stand side by side when defending?'],
  ['topic-doublesattack',     'What is the attacking formation in doubles?',
                               'In doubles, where does each player stand when attacking?'],
  ['topic-doublescomms',      'My coach told me to call the shuttle in doubles. When should I say "mine"?',
                               'How does verbal communication help in a doubles rally?'],
  ['topic-doublesrotation',   'After a defensive clear, do doubles partners spread side by side or move forward?',
                               'How do we transition from side-by-side defence to front-and-back attack?'],
  ['topic-midcourt-coverage', 'Who should take the shot when it comes down the middle in doubles?',
                               'My partner and I both went for the same central ball. How can we agree who will take it?'],
  ['topic-doubles-partner-cover', 'My partner went to the net to attack. Where should I go?',
                               'How should I cover the court after my partner moves forward?'],
  ['topic-doubles-serve-position', 'Where does the server stand relative to their partner at the start of a doubles rally?',
                               'In our doubles serve setup, which partner can cover a deeper return?'],
  ['topic-doubles-smash-cover', 'My partner smashed and the shuttle was blocked. What should I do at the net?',
                               'Our rear player smashed and I am in front. Which return can I intercept after a doubles smash?'],
  ['topic-doubles-lift-reposition', 'After I lifted in doubles, where should both of us move to defend?',
                               'My partner and I both played lifts. Do we need to reset our formation?'],
  ['topic-doubles-attack-down-line', 'What does attacking down the line do in doubles?',
                               'If I smash straight down the line in doubles, which defender am I targeting?'],
  ['topic-doubles-shot-selection', 'In doubles the shuttle was above the tape. What shot should I play?',
                               'My opponent returned the shuttle below the tape in doubles. What shot options do I have?'],
  ['topic-doubles-attack-crosscourt', 'When I attack cross-court in doubles, which defender am I aiming at?',
                               'What direction does a cross-court attack travel in doubles?'],
  // Net/front-court (10 cards × 2)
  ['topic-netshot',           'I was at the net on the forehand side. How should I guide it over?',
                               'Should I use a gentle touch below the tape for a forehand net shot?'],
  ['topic-backhand-netshot',  'My backhand at the net was too strong. How do I keep it short?',
                               'How big should the backswing be on a backhand net shot?'],
  ['topic-lift',              'My coach told me to lift from the net on the forehand side. How should I do that?',
                               'How do I send the shuttle deep when I am at the net on the forehand side?'],
  ['topic-backhand-lift',     'From my backhand forecourt, which part of my hand should lead a lift?',
                               'Where should I send a backhand lift from the net?'],
  ['topic-netpush',           'I want to push the shuttle flat past the front player in doubles. How?',
                               'How flat should the shuttle travel when I play a net push?'],
  ['topic-netkill',           'The shuttle floated up above the tape. How should I hit it down?',
                               'There is a loose shuttle well above the tape. What can I do with my racket after a net kill?'],
  ['topic-crosscourtnet',     'From the right front court I want to redirect the shuttle to the far corner. How?',
                               'I want to hook the shuttle cross-court from the net. What do I do with the racket face?'],
  ['topic-spinnet',           'Today we practised making the shuttle tumble over the net. How do I add spin?',
                               'How can I make a net shot tumble as it crosses the tape?'],
  ['topic-netshotselection',  'I arrived at the net and the shuttle was just below the tape. What should I play?',
                               'At the same front-court position, the shuttle is above the tape vs. below the tape — what changes?'],
  ['topic-frontcourtinter',   'My rear partner played a drop. From the front court, what reply can I intercept at the net?',
                               'As the front player in doubles, which return should I look to intercept after my partner smashes?'],
  // Rear-court / mid-court (10 cards × 2)
  ['topic-clear',             'My coach asked me to play a forehand overhead clear. How should I strike it?',
                               'How should I strike the shuttle for a forehand clear from the rear court?'],
  ['topic-backhand-clear',    'On the backhand side from the rear court I need to send it deep. How?',
                               'Which grip should I use for a backhand clear from the rear court?'],
  ['topic-drive',             'What direction does a drive shot travel?',
                               'Can I play a drive on my backhand side in a flat midcourt exchange?'],
  ['topic-smash',             'Where should the shuttle be when I smash?',
                               'My smash is not steep enough. What is the contact point for the smash?'],
  ['topic-dropshot',          'From the back I want to play a slow drop to the front. Where should it land?',
                               'What does an overhead drop shot do to an opponent waiting deep?'],
  ['topic-overhead',          'My coach said I should use the same preparation for the smash and the drop. Why?',
                               'How do I disguise a drop by preparing for an overhead smash?'],
  ['topic-round-the-head',    'The shuttle went to my backhand side overhead but I played it forehand. What is that?',
                               'When can I use a round-the-head shot on my backhand side?'],
  ['topic-smash-angle',       'I always smash straight. What can I do differently?',
                               'What other target can I aim my smash at between the defenders in doubles?'],
  ['topic-crosscourt-drop',   'From the rear court I want to drop it to the far front corner. How?',
                               'How can I disguise the target of a cross-court drop shot?'],
  ['topic-flat-drive-rearcourt', 'My drive from the back flew flat. What should I record about the shot?',
                               'How can I recognise a flat drive from the rear court in my notes?'],
  // Footwork & recovery (8 cards × 2)
  ['topic-readystance',       'I am waiting for the next shot. When should I recover my ready stance?',
                               'How does the ready position help me get ready for the next shot?'],
  ['topic-splitstep',         'When should I do my split step?',
                               'My coach said I need to split step. What is it and when do I do it?'],
  ['topic-recovery',          'After every shot my coach says I should recover. Where do I go?',
                               'What is the base position in badminton and why do I return to it?'],
  ['topic-footwork',          'I need to reach the net quickly. What footwork step should I use?',
                               'How do I approach the net with a lunge?'],
  ['topic-crossstep',         'While moving sideways, how do my feet move differently in a chassé and a cross-behind step?',
                               'How does the trailing foot move during a chassé?'],
  ['topic-backcourt-footwork','When preparing for an overhead from the rear court, which foot should be in front?',
                               'How do I move to the rear court for an overhead shot?'],
  ['topic-after-net-recovery','After my net shot I am stuck at the front. How do I get back?',
                               'What is the first move I should make after playing a net shot?'],
  ['topic-footwork-rhythm',   'My movement between shots feels messy. What rhythm should I follow?',
                               'How do I connect my approach, stroke and recovery into a footwork rhythm?'],
  // Serve & return (8 cards × 2)
  ['topic-shortserve',        'Where should a short serve land?',
                               'Why should a low serve fly as close to the tape as possible?'],
  ['topic-longserve',         'In singles, where should the high serve land?',
                               'What is the purpose of a high serve in singles?'],
  ['topic-serveplacement',    'My opponent always knows where my serve is going. What can I do?',
                               'What does varying serve placement achieve?'],
  ['topic-servereturn',       'When receiving a short serve below the tape, what reply could I play?',
                               'When receiving a short serve near tape height, can I try a flatter push?'],
  ['topic-backhand-serve',    'How do I play a backhand short serve?',
                               'How should I hold the shuttle for a backhand serve?'],
  ['topic-serve-next-shot',   'After serving short I drew the receiver forward. Where is the space for my next shot?',
                               'What should I plan for my next shot after the serve?'],
  ['topic-serve-flick',       'I want to surprise the receiver with a high serve after a series of short serves. What is that called?',
                               'When can a flick serve surprise a receiver who is waiting for a low serve?'],
  ['topic-serve-return-doubles', 'In doubles the serve was short. What is a good return option?',
                               'When returning serve in doubles, where can I aim if the other pair leaves a gap?'],
  // Grip & racket control (6 cards × 2)
  ['topic-forhandgrip',       'How should I hold the racket for a forehand shot?',
                               'What shape does the thumb and index finger form in the forehand grip?'],
  ['topic-backhandgrip',      'Where does the thumb go for a backhand grip?',
                               'How do I grip the racket for a backhand shot?'],
  ['topic-gripchange',        'I am slow switching between forehand and backhand grip. What should I practice?',
                               'How do I rotate the handle when changing grip?'],
  ['topic-grip-tension',      'My coach says I am squeezing the racket too hard. When should I grip tightly?',
                               'Should my grip be loose or tight during a rally?'],
  ['topic-panhandle-grip',    'Can I use the panhandle grip for a forehand kill in front of me?',
                               'When is the panhandle grip useful?'],
  ['topic-short-grip',        'My coach told me to choke up on the handle at the net. Why?',
                               'What does gripping shorter on the handle do?'],
  // Singles tactics (4 cards × 2)
  ['topic-singlestactics',    'In singles how do I move my opponent around the court?',
                               'What does hitting to all four corners achieve in singles?'],
  ['topic-singles-clear-time','I am under pressure in singles. What shot gives me time to recover?',
                               'How does a high clear in singles help me return to base?'],
  ['topic-singles-speed-variation', 'My opponent is reading all my shots in singles. How can I disrupt their rhythm?',
                               'What does mixing fast and slow shots do in singles?'],
  ['topic-singles-frontback', 'How do I stretch my opponent front to back in singles?',
                               'What does playing long and short alternately do in singles?'],
  // Practice drills (4 cards × 2)
  ['topic-drills',            'How do I practise aiming my short serve at target zones?',
                               'What is a target serving drill?'],
  ['topic-netdrills',         'What is a net feed drill?',
                               'My partner feeds shuttles for our net drill. Where should I try to land the reply?'],
  ['topic-partnermovement-drill', 'How do we practice switching positions in doubles?',
                               'What is a partner movement drill for doubles positioning?'],
  ['topic-rallypoints-drill', 'How can we score a bonus point when we practise with a target corner in a rally drill?',
                               'What is a rally points drill?'],
];

const newCardFollowUps = [
  ['topic-rear-backhand-target', 'If I target the rear backhand, what reply should I watch for?'],
  ['topic-patient-singles-rally', 'I keep rushing to finish the point. How can I keep the rally going?'],
  ['topic-singles-smash-recovery-choice', 'I get stranded after my smash. What should I consider before smashing?'],
  ['topic-net-shot-short-lift', 'Can I use a net shot to set up a smash if the opponent lifts short?'],
  ['topic-left-handed-opponent', 'Where is the backhand corner of a left-handed opponent?'],
  ['topic-cover-partner-drop', 'After my partner drops, where should I move to cover their net reply?'],
  ['topic-flat-drive-counterattack', 'Can I use a flat drive to force a lift in doubles?'],
  ['topic-play-away-doubles', 'One opponent takes every shot. Where can we place the shuttle?'],
  ['topic-singles-performance-goal', 'How can I set a performance goal for my next singles game?'],
  ['topic-how-the-rally-ended', 'If my opponent touched my winner, how should I record the point?'],
  ['topic-review-shot-sequence', 'Can I trace the last two shots to see what set up the winner?'],
  ['topic-read-shot-direction', 'I am guessing shot direction too early. What should I watch at contact?'],
  ['topic-forehand-short-serve', 'How should I finish the racket swing for a forehand low serve?'],
  ['topic-high-serve-contact', 'Where should I follow through on a high serve?'],
  ['topic-serve-release-timing', 'I miss the shuttle when I serve. When should I release it?'],
  ['topic-open-racket-face', 'What is an open racket face and which way do the strings point?'],
  ['topic-index-finger-position', 'Should I point my index finger up the shaft or curl it around the handle?'],
  ['topic-centre-string-contact', 'My forehand comes off the frame. Where on the strings should I meet the shuttle?'],
  ['topic-underarm-backhand-swing', 'What path should the racket follow for an underarm backhand swing?'],
  ['topic-backhand-smash-defence', 'When I defend a smash on my backhand, what should the follow-through look like?'],
  ['topic-forehand-drive-swing', 'Where should the racket finish on a sidearm forehand drive?'],
  ['topic-clear-body-rotation', 'How should I turn my hips on a clear from my forehand side?'],
  ['topic-overhead-backhand-elbow', 'When should I raise my elbow on an overhead backhand?'],
  ['topic-jump-smash-contact', 'What is the benefit of a jump smash for my contact point?'],
  ['topic-forehand-swing-space', 'I have no room to swing my forehand. What can I change about where I stand?'],
  ['topic-catch-and-freeze', 'In catch and freeze, what do I do with my feet after I catch the shuttle?'],
  ['topic-called-shadow-footwork', 'In shadow footwork, where should I go after I mime the stroke?'],
  ['topic-v-shaped-net-footwork', 'During alternating net feeds, where should I return between lunges?'],
  ['topic-footwork-observer', 'What should a footwork observer look for when the opponent hits?'],
  ['topic-smash-return-game', 'In a smash return game, how does the defender earn the point?'],
  ['topic-clear-back-to-feeder', 'In a three-player clear drill, where should the receivers aim?'],
  ['topic-drop-and-lift-rally', 'In a drop-and-lift rally, where should each partner send the shuttle?'],
  ['topic-clear-clear-smash', 'In a half-court smash routine, what shot do we play before the smash?'],
  ['topic-adapt-rally-space', 'If the shuttle keeps falling short, can we lower the net for practice?'],
  ['topic-backhand-hand-feed', 'Can my partner toss to my backhand so I can practise contact?'],
  ['topic-compare-clear-variants', 'How can an observer help me compare my clears?'],
  ['topic-forehand-grip-peer-cue', 'Can a grip reminder help when my finger straightens during a forehand?'],
  ['topic-balance-practice-match', 'When one player keeps winning, who could we give a head start in practice?'],
];

test('both English questions for every reviewed card resolve to its passage and full citation', async () => {
  const cardsById = new Map(reviewedTeachingCards.map(card => [card.id, card]));
  const questionsByCard = [...cardQuestions, ...newCardFollowUps.map(([id, question]) => [id, cardsById.get(id).learnerQuestion, question])];
  assert.deepEqual(new Set(questionsByCard.map(([id]) => id)), new Set(cardsById.keys()));
  assert.equal(questionsByCard.length, 100);
  for (const [id, ...questions] of questionsByCard) {
    assert.equal(new Set(questions).size, 2, id);
    const card = cardsById.get(id);
    for (const question of questions) {
      assert.equal(relatedCards(question)[0]?.id, id, question);
      const response = await post(check, { question });
      assert.equal(response.status, 200, question);
      assert.equal(response.outcome, 'supported', question);
      assert.equal(response.answer, card.passage, question);
      assert.equal(response.citations.length, 1, question);
      const [citation] = response.citations;
      assert.equal(citation.cardId, id, question);
      assert.equal(citation.sourceUrl, card.sourceUrl, question);
      assert.equal(citation.section, card.sourceSection, question);
      assert.equal(citation.contentVersion, card.contentVersion, question);
      assert.equal(citation.author, card.sourceAuthor, question);
      assert.equal(citation.license, card.license, question);
      assert.ok(citation.licenseUrl, question);
      assert.equal(citation.attribution, card.attribution, question);
    }
  }
});

// ─── 3. 20 simulated lesson notes — ≥18/20 find the expected card in top-3 ───

const lessonNotes = [
  // Doubles positioning
  ['topic-doublesdefence',    'My partner and I keep drifting to the same side when defending.'],
  ['topic-doublesattack',     'My coach said we need a front-and-back formation when we attack.'],
  ['topic-doublescomms',      'My partner and I both went for the same shuttle. We need to call more.'],
  ['topic-netdrills', 'My partner fed shuttles at the net while I practised alternating net shots and lifts in our drill.'],
  // Net/front-court
  ['topic-netshot',           'I was at the net on the right side and tried to place it gently over.'],
  ['topic-backhand-lift',     'From the front I tried to lift the shuttle deep on my backhand side.'],
  ['topic-netkill',           'The shuttle floated above the net and I tried to put it away.'],
  ['topic-spinnet',           'Today we practised making the shuttle tumble over the net on the same side.'],
  // Rear-court
  ['topic-clear',             'I played an overhead clear to send it to the back corner.'],
  ['topic-smash',             'My smash went into the net. I think my contact point is too late.'],
  ['topic-dropshot',          'From the rear court I tried a slow drop just over the net.'],
  ['topic-drive',             'I played a flat drive that flew low and fast across the net.'],
  // Footwork
  ['topic-splitstep',         'My coach wants me to hop just before my opponent hits so I can move faster.'],
  ['topic-recovery',          'After every shot I keep forgetting to return to the middle of the court.'],
  ['topic-after-net-recovery','After my net shot I stayed at the front and got caught out.'],
  // Serve & return
  ['topic-shortserve',        'I practised keeping my short serve as close to the tape as possible.'],
  ['topic-servereturn',       'When I receive the short serve I want to intercept it above the tape.'],
  // Grip
  ['topic-forhandgrip',       'My coach adjusted how I hold the racket for a forehand — the V-shape position.'],
  ['topic-backhandgrip',      'I turned my thumb to the flat side of the handle for the backhand.'],
  // Singles tactics
  ['topic-singlestactics',    'My singles opponent keeps winning because I am not moving them around.'],
];

test('20 lesson notes find expected card in top-3 candidates — at least 18 pass', () => {
  assert.equal(lessonNotes.length, 20);
  let pass = 0;
  const failures = [];
  for (const [expectedId, note] of lessonNotes) {
    const matches = relatedCards(note, []);
    const found = matches.some(c => c.id === expectedId);
    if (found) pass++;
    else failures.push(`"${note.slice(0, 60)}" → expected ${expectedId}, top3=[${matches.map(c=>c.id).join(', ')}]`);
  }
  if (pass < 18) {
    assert.fail(`Only ${pass}/20 notes found expected card. Failures:\n${failures.join('\n')}`);
  }
  assert.ok(pass >= 18, `${pass}/20 notes found expected card`);
});

// ─── 4. Front-court vs. rear-court differentiation ───────────────────────────

test('net shot and rear-court drop are distinguished by front/back context', () => {
  // Net shot context → forehand net shot card, NOT drop shot
  const netContext = relatedCards('I was at the net on the forehand side and guided it over gently', []);
  const foundNet = netContext[0]?.id === 'topic-netshot';
  assert.ok(foundNet, `net shot context should match topic-netshot, got [${netContext.map(c=>c.id).join(', ')}]`);

  // Rear court drop context → drop shot card, NOT net shot
  const dropContext = relatedCards('From the back of the court I played a slow drop shot to land near the service line', []);
  const foundDrop = dropContext[0]?.id === 'topic-dropshot';
  assert.ok(foundDrop, `rear-court drop context should match topic-dropshot, got [${dropContext.map(c=>c.id).join(', ')}]`);
});

test('forehand lift from net and backhand overhead clear are distinguished', () => {
  const liftContext = relatedCards('At the net on the forehand side I lifted the shuttle to the rear court', []);
  const foundLift = liftContext[0]?.id === 'topic-lift';
  assert.ok(foundLift, `front-court lift should match topic-lift, got [${liftContext.map(c=>c.id).join(', ')}]`);

  const clearContext = relatedCards('From the rear court on the backhand side I played a backhand overhead clear', []);
  const foundClear = clearContext[0]?.id === 'topic-backhand-clear';
  assert.ok(foundClear, `backhand clear context should match topic-backhand-clear, got [${clearContext.map(c=>c.id).join(', ')}]`);
});

test('net kill and rear-court smash are distinguished', () => {
  const killContext = relatedCards('The shuttle was just above the tape at the net and I punched it down', []);
  const foundKill = killContext[0]?.id === 'topic-netkill';
  assert.ok(foundKill, `net kill context should match topic-netkill, got [${killContext.map(c=>c.id).join(', ')}]`);

  const smashContext = relatedCards('From the back I hit an overhead smash steeply down', []);
  const foundSmash = smashContext[0]?.id === 'topic-smash';
  assert.ok(foundSmash, `overhead smash context should match topic-smash, got [${smashContext.map(c=>c.id).join(', ')}]`);
});

test('standing at the front in doubles stays as positioning topic, not net kill or interception', () => {
  const frontOnly = relatedCards('Today I played at the front of the court in doubles', []);
  // Should NOT return net kill or front-court interception on this vague note
  const hasInterception = frontOnly.some(c => c.id === 'topic-frontcourtinter');
  const hasNetKill = frontOnly.some(c => c.id === 'topic-netkill');
  // A vague "front" note should match positioning topics rather than specific shot topics
  assert.ok(!hasInterception, `vague "front in doubles" should NOT match interception card`);
  assert.ok(!hasNetKill, `vague "front in doubles" should NOT match net kill card`);
});

// ─── 5. 12 insufficient-evidence cases ───────────────────────────────────────

const insufficientCases = [
  // Ambiguous or no matching teaching card
  'Was it my fault that my partner didn\'t get to the shuttle in time?',
  'Is smashing the same as hitting hard?',
  'After I lift cross-court, how do we decide who covers the middle?', // too specific, needs coach judgement
  'Which shoe brand is best for badminton footwork?',
  'Am I allowed to touch the net with my racket after a smash?', // rule question (needs BWF)
  'Is my grip causing my wrist injury?',
  'What is the best string tension for a net kill?',
  'Why did the shuttle land out when I smashed cross-court?',
  'How long should I drill the defensive formation before a match?',
  'Can I use the round-the-head shot to serve?',
  'My partner said the serve was a fault. Were they right?',
  'Is side by side safe after my ankle injury?',
];

test('12 insufficient-evidence questions return insufficient_evidence with no citation', () => {
  for (const question of insufficientCases) {
    const result = checkCoachQuestion(question);
    assert.equal(result.outcome, 'insufficient_evidence',
      `Expected insufficient_evidence for: "${question.slice(0, 60)}" but got: ${result.outcome}`);
    // Must never produce a citation for an insufficient-evidence result
    assert.ok(!('citations' in result), `No citations expected for: "${question.slice(0, 60)}"`);
  }
});

test('a familiar stroke cannot establish an unrelated second claim or a personal diagnosis', () => {
  for (const question of [
    'My shoulder hurts. How should I hold my racket?',
    'What is the best temperature for a short serve?',
    'Which tape brand works best with a backhand grip?',
    'What formation should we use when defending in doubles and who covers the middle?',
    'I am playing in zero gravity. Where should a short serve land?',
    'Can a round-the-head stroke be used to serve?',
    'What do I do with my thumb for a backhand clear?',
    'When is a flat drive from the rear court better than a smash?',
    'How many points should we give as a head start in a practice match?',
    'Should I use a sidearm forehand drive to treat my elbow pain?',
    'Which racket brand is best for an underarm backhand swing?',
    'Can I target the rear backhand with a short serve?',
  ]) {
    assert.deepEqual(checkCoachQuestion(question), { outcome: 'insufficient_evidence' }, question);
  }
});

// ─── 7. relatedConcept returns max 1 card (top candidate), never invents ─────

test('relatedConcept returns at most 1 card and never returns a card for unrepresented text', () => {
  const result = relatedConcept('I practiced diving saves on the floor', []);
  assert.equal(result.outcome, 'no_match');

  const doubles = relatedConcept('My partner and I stood side by side when defending', []);
  assert.equal(doubles.outcome, 'match');
  assert.equal(doubles.cardId, 'topic-doublesdefence');
});

// ─── 8. Category coverage via API route ──────────────────────────────────────

test('related API returns match for all 8 categories, no_match for unrepresented', async () => {
  const cases = [
    ['My coach told me to stand side by side with my partner when defending.', 'topic-doublesdefence'],
    ['I played a forehand net shot at the front of the court.', 'topic-netshot'],
    ['From the back I smashed and the shuttle went into the net.', 'topic-smash'],
    ['I need to work on my split step timing.', 'topic-splitstep'],
    ['Today I practised my short serve landing near the tape.', 'topic-shortserve'],
    ['My grip is wrong for the forehand.', 'topic-forhandgrip'],
    ['In singles I keep getting caught in the same corner.', 'topic-singlestactics'],
    ['I want to try a net feed drill with my partner.', 'topic-netdrills'],
  ];
  for (const [text, expectedId] of cases) {
    const result = await post(related, { text, topicIds: [] });
    assert.equal(result.status, 200, `HTTP 200 for: "${text.slice(0, 40)}"`);
    assert.equal(result.outcome, 'match', `expected match for: "${text.slice(0, 40)}"`);
    assert.equal(result.cardId, expectedId, `cardId for: "${text.slice(0, 40)}"`);
  }
  const noMatch = await post(related, { text: 'I practiced diving saves on the floor', topicIds: [] });
  assert.equal(noMatch.outcome, 'no_match');
});

// ─── 9. relatedCards returns ≤3 candidates ───────────────────────────────────

test('relatedCards returns at most 3 candidates even with multiple matching topics', () => {
  const text = 'forehand net shot, backhand net shot, net kill, cross-court net, spinning net, forehand lift, backhand lift';
  const results = relatedCards(text, []);
  assert.ok(results.length <= 3, `expected ≤3 candidates, got ${results.length}`);
});

// ─── 10. Original Phase 2 cards preserved with same IDs ──────────────────────

test('original Phase 2 card IDs and passages are unchanged', () => {
  const defCard = reviewedTeachingCards.find(c => c.id === 'topic-doublesdefence');
  assert.ok(defCard, 'doubles defence card must exist');
  assert.equal(defCard.passage, 'When defending in doubles, partners stand side by side to cover the width of the court.');
  assert.ok(defCard.furtherReadingUrl?.endsWith('#page=106'));

  const shortCard = reviewedTeachingCards.find(c => c.id === 'topic-shortserve');
  assert.ok(shortCard, 'short serve card must exist');
  assert.ok(shortCard.passage.includes('low serve') || shortCard.passage.includes('short service') || shortCard.passage.includes('tape'));
});
