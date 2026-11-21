import type { CardEntry, CardSource } from './card-entry';

const oakKs3 = 'https://www.thenational.academy/teachers/programmes/physical-education-secondary-ks3/units/net-and-wall-games-understand-effective-performance-in-badminton/lessons/';

const shotSelection: CardSource = {
  author: 'Oak National Academy',
  title: 'Shot selection',
  url: 'https://www.thenational.academy/teachers/programmes/physical-education-secondary-ks4-gcse-ocr/units/non-examined-assessment-badminton-practical/lessons/shot-selection',
  license: 'OGL v3.0',
};

const ladderCompetition: CardSource = {
  author: 'Oak National Academy',
  title: 'Ladder competition',
  url: oakKs3 + 'ladder-competition',
  license: 'OGL v3.0',
};

const smashAndDefence: CardSource = {
  author: 'Oak National Academy',
  title: 'Smash and defence',
  url: oakKs3 + 'smash-and-defence',
  license: 'OGL v3.0',
};

const strategy: CardSource = {
  author: 'English Wikibooks contributors',
  title: 'Badminton/Strategy',
  url: 'https://en.wikibooks.org/wiki/Badminton/Strategy',
  license: 'CC BY-SA 4.0',
};

const drive: CardSource = {
  author: 'UGA PEDB Program',
  title: '5. Drive, Smash & Drop Shot',
  url: 'https://open.online.uga.edu/badminton/chapter/drivesmashanddropshot/',
  license: 'CC BY 4.0',
};

const observingSingles: CardSource = {
  author: 'G. Torres-Luque, J. C. Blanca-Torres, J. M. Giménez-Egido, D. Cabello-Manrique and E. Ortega-Toro',
  title: 'Design, Validation, and Reliability of an Observational Instrument for Technical and Tactical Actions in Singles Badminton',
  url: 'https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2020.582693/full',
  license: 'CC BY 4.0',
};

const readingDirection: CardSource = {
  author: 'Q. Wu, B. Zhao, Z. Zhang, X. Liu, Z. Liu, L. Wu and W. Wang',
  title: 'Badminton expertise shapes cue extraction and evidence accumulation during perceptual prediction',
  url: 'https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2026.1828824/full',
  license: 'CC BY 4.0',
};

export const tacticsCards: CardEntry[] = [
  {
    id: 'topic-rear-backhand-target',
    category: 'singles',
    title: 'Testing the rear backhand corner',
    aliases: ['target the rear backhand', 'push them deep on their backhand', 'aim for the backhand corner', '壓對手反手後場', '打對方反手底線'],
    passage: 'Send the shuttle deep to the corner on your opponent’s backhand side. Watch the reply. If that corner draws a short return, you have found a target you can use again.',
    learnerQuestion: 'How can I tell whether the rear backhand corner is a good target?',
    appliesWhen: 'You can place a deep shot and want to learn which corner puts your opponent under pressure.',
    source: shotSelection,
    section: 'Key learning points, point 2',
  },
  {
    id: 'topic-patient-singles-rally',
    category: 'singles',
    title: 'Keeping a singles rally alive',
    aliases: ['trying to win every shot', 'rushing to finish the point', 'keep the rally going', '急著一拍打死', '每球都想打死'],
    passage: 'If attempts to end the point keep going out, choose a return you can keep in. Vary its pace or placement across the next few shots and make your opponent play another reply.',
    learnerQuestion: 'What can I change when trying to finish every point costs me easy shots?',
    appliesWhen: 'Several singles rallies have ended with your own rushed attempts to hit a winner.',
    source: shotSelection,
    section: 'Common misconception, choosing when to attack',
  },
  {
    id: 'topic-singles-smash-recovery-choice',
    category: 'singles',
    title: 'Choosing when to smash in singles',
    aliases: ['smash from a bad position', 'stranded after my smash', 'unable to cover my smash return', '殺球後來不及接', '單打勉強殺球'],
    passage: 'Before smashing, consider where a defender could return it. If you would struggle to reach that reply on your own, keep the rally going and wait for a better attacking position.',
    learnerQuestion: 'When is a smash worth attempting in singles?',
    appliesWhen: 'You can reach an overhead shuttle but may be stranded after attacking it.',
    source: strategy,
    section: 'Singles, choosing when to smash',
  },
  {
    id: 'topic-net-shot-short-lift',
    category: 'singles',
    title: 'Setting up a smash with a net shot',
    aliases: ['force a short lift', 'net shot to set up a smash', 'make them lift short', '放網逼對方挑球', '搓球後等殺球'],
    passage: 'A tight net shot can make your opponent lift short of the back court. Watch the height and depth of that lift so you can attack it if the chance comes.',
    learnerQuestion: 'How can my net shot set up a smash on the next stroke?',
    appliesWhen: 'You reach the shuttle near the tape and want to build a two-shot attack.',
    source: strategy,
    section: 'Opening discussion, net shot and short lift',
  },
  {
    id: 'topic-left-handed-opponent',
    category: 'singles',
    title: 'Finding a left-hander’s backhand',
    aliases: ['playing a left hander', 'left handed opponent', 'wrong corner against a lefty', '遇到左撇子', '左手球員的反手'],
    passage: 'Look at which hand holds the racket. Facing a left-hander, their backhand corner is on your left. A shot to your right goes towards their forehand.',
    learnerQuestion: 'Which corner is the backhand when I face a left-handed opponent?',
    appliesWhen: 'Your usual backhand target keeps giving a left-handed player a forehand.',
    source: strategy,
    section: 'Left Handed Singles, identifying the racket side',
  },
  {
    id: 'topic-cover-partner-drop',
    category: 'doubles',
    title: 'Covering the net after a partner’s drop',
    aliases: ['after my partner drops', 'cover their net reply', 'partner plays a rear court drop', '搭檔吊球後我站哪', '隊友吊球我跟網'],
    passage: 'When your rear partner plays a drop, move closer to the net. If the opponent plays another soft shot back, you will be in position to meet it.',
    learnerQuestion: 'Where should the front player move after a partner plays a drop?',
    appliesWhen: 'You are in front and your partner has just played softly from the rear court.',
    source: strategy,
    section: 'Doubles, front player’s position after a rear-court drop',
  },
  {
    id: 'topic-flat-drive-counterattack',
    category: 'doubles',
    title: 'Turning a flat exchange into an attack',
    aliases: ['drive to force a lift', 'take the attack back with a drive', 'counter with a flat drive', '平抽逼對方起球', '平抽搶回主動'],
    passage: 'In a quick midcourt exchange, send a flat drive low over the net. If the other pair has to return it upwards, you or your partner can attack the next shuttle.',
    learnerQuestion: 'How can a flat drive give our pair a chance to attack?',
    appliesWhen: 'Both pairs are exchanging fast shots at midcourt and you want the opponents to lift.',
    source: drive,
    section: 'Drive, counter-attacking from midcourt',
  },
  {
    id: 'topic-play-away-doubles',
    category: 'doubles',
    title: 'Playing away from the stronger opponent',
    aliases: ['avoid their strongest player', 'one opponent takes every shot', 'hit away from the better player', '避開對面主攻手', '對面強的那個一直搶球'],
    passage: 'If one opponent keeps taking charge, pick an area their partner covers and place the shuttle there. Notice who actually receives it before choosing that target again.',
    learnerQuestion: 'How can we keep the stronger opponent from taking so many shots?',
    appliesWhen: 'One member of the opposing doubles pair keeps dictating the rallies.',
    source: ladderCompetition,
    section: 'Key learning points, point 2',
  },
  {
    id: 'topic-singles-performance-goal',
    category: 'singles',
    title: 'Choosing a goal you can check after a game',
    aliases: ['set a performance goal', 'judge progress after losing', 'match goal beyond the score', '輸球怎麼看進步', '比賽表現目標'],
    passage: 'Pick one action to check during a singles game. For example, did you meet your overhead shots high and in front? After the game, use that observation to judge your progress even if you lost.',
    learnerQuestion: 'How can I tell whether I improved in a game I lost?',
    appliesWhen: 'The score is all you remember and you want a more specific goal for the next game.',
    source: smashAndDefence,
    section: 'Key learning points, points 1 and 4, and the definition of a performance goal',
  },
  {
    id: 'topic-how-the-rally-ended',
    category: 'singles',
    title: 'Telling a winner from a missed return',
    aliases: ['was it a clean winner', 'opponent touched my winner', 'record a missed return', '對手有碰到算致勝球嗎', '分辨致勝球跟回球失誤'],
    passage: 'In your match notes, distinguish an untouched winner from a shot the opponent reached but failed to return. Both earn a point. A separate mark for each lets you see how you won your rallies.',
    learnerQuestion: 'How do I record a winner when my opponent gets a racket to the shuttle?',
    appliesWhen: 'You are reviewing singles points and want to describe exactly how each rally ended.',
    source: observingSingles,
    section: 'Table 2, stroke effectiveness (winner and partial continuity)',
  },
  {
    id: 'topic-review-shot-sequence',
    category: 'singles',
    title: 'Tracing the shots that set up a point',
    aliases: ['what set up the winner', 'review the shot before the winner', 'trace the last two shots', '回想得分前一拍', '分析最後兩拍'],
    passage: 'Work backwards from the last shot. Note the stroke just before it and where it went. For example, “short straight lift, then smash” tells you how the opening arose.',
    learnerQuestion: 'What should I look at before the final shot when reviewing a rally?',
    appliesWhen: 'You remember the winning stroke but want to understand what made it possible.',
    source: observingSingles,
    section: 'Table 3, order of the stroke, stroke type and shuttle trajectory',
  },
  {
    id: 'topic-read-shot-direction',
    category: 'singles',
    title: 'Reading shot direction as contact unfolds',
    aliases: ['guessing shot direction too early', 'read the opponent at contact', 'fooled by the first movement', '太早猜對手球路', '判斷對手出球方向'],
    passage: 'The opponent’s movement before contact offers an early clue. Watch the racket at contact and the shuttle as it leaves. Those later cues can help you revise an early guess about its direction.',
    learnerQuestion: 'What can I watch when my first guess about shot direction is wrong?',
    appliesWhen: 'You often commit to a direction while the opponent is still preparing to hit.',
    source: readingDirection,
    section: 'Introduction and Discussion, cues before contact, at contact and in early shuttle flight',
  },
];
