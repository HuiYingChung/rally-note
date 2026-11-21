import type { CardEntry, CardSource } from './card-entry';

const oak = 'https://www.thenational.academy/teachers/programmes/';
const ks4Unit = '/units/non-examined-assessment-badminton-practical/lessons/';
const uga = 'https://open.online.uga.edu/badminton/chapter/';

const oakLesson = (title: string, path: string): CardSource => ({
  author: 'Oak National Academy',
  title,
  url: oak + path,
  license: 'OGL v3.0',
});

const ugaChapter = (title: string, path: string): CardSource => ({
  author: 'UGA PEDB Program, University of Georgia',
  title,
  url: uga + path + '/',
  license: 'CC BY 4.0',
});

const serving = oakLesson('Serving long and short', 'physical-education-secondary-ks4-gcse-aqa' + ks4Unit + 'serving-long-and-short');
const forehands = oakLesson('Forehand shots', 'physical-education-secondary-ks4-gcse-ocr' + ks4Unit + 'forehand-shots');
const backhands = oakLesson('Backhand shots', 'physical-education-secondary-ks4-gcse-aqa' + ks4Unit + 'backhand-shots');
const beginnerForehand = oakLesson('The forehand', 'physical-education-primary-ks2/units/net-and-wall-games-tactics-to-overcome-an-opponent-through-badminton/lessons/the-forehand');
const exploringShots = oakLesson('Exploring ways to win the point', 'physical-education-secondary-ks3/units/net-and-wall-games-technical-proficiency-and-problem-solving-through-badminton/lessons/exploring-ways-to-win-the-point');
const smashDefence = oakLesson('Smash and defence', 'physical-education-secondary-ks3/units/net-and-wall-games-understand-effective-performance-in-badminton/lessons/smash-and-defence');

const knsu = 'https://files.knsu.de/spielsportarten/badminton/grundschlaege/';
const shortServe: CardSource = {
  author: 'David Reifenrath, Thomas Bach, Christian Anhaus and Rasim Ahmedan (KNSU)',
  title: 'Einführung in die Grundschlagarten im Badminton',
  url: knsu + 'th_einfuehrung_in_die_grundschlagarten_im_badminton/th_einfuehrung_in_die_grundschlagarten_im_badminton.pdf#page=5',
  license: 'CC BY-SA 4.0',
  translated: true,
};
const smashReturn: CardSource = {
  author: 'Vanessa Schmitz, Christian Bien and Felix Weyer (KNSU)',
  title: 'Schlagtechniken im Badminton',
  url: knsu + 'ui_schlagtechniken_im_badminton/ui_schlagtechniken_im_badminton.pdf#page=7',
  license: 'CC BY-SA 4.0',
  translated: true,
};

export const strokesCards: CardEntry[] = [
  {
    id: 'topic-forehand-short-serve',
    category: 'service',
    title: 'A short serve with the forehand',
    aliases: ['forehand low serve', 'keep my forehand serve low', 'short serve on my forehand', '正手發短球', '正手發小球'],
    passage: 'For a short forehand serve, start with your non-racket foot forward. Shift your weight onto it as you swing the racket beside you. Guide the cork forward with a small push and finish with the racket low so the shuttle skims the net.',
    learnerQuestion: 'How can I keep my forehand serve low?',
    appliesWhen: 'A player wants to serve short using the forehand side of the racket.',
    source: shortServe,
    section: 'Kurzer Vorhandaufschlag, p. 5',
  },
  {
    id: 'topic-high-serve-contact',
    category: 'service',
    title: 'Contact and follow-through on a high serve',
    aliases: ['high serve contact point', 'where to hit my high serve', 'follow through on a high serve', '發高遠球擊球點', '發長球收拍'],
    passage: 'Stand side-on and release the shuttle in front of your lead foot. Swing up to meet it there, with your palm facing the direction of the serve. Let the racket finish across your body towards the opposite shoulder.',
    learnerQuestion: 'Where should I meet the shuttle on a forehand high serve?',
    appliesWhen: 'A server is finding the contact point for a high, deep forehand serve.',
    source: ugaChapter('Badminton — Serving', 'serving'),
    section: 'Deep (Long) Serve',
  },
  {
    id: 'topic-serve-release-timing',
    category: 'service',
    title: 'Timing the shuttle release on a serve',
    aliases: ['miss the shuttle when I serve', 'release the shuttle too early', 'timing my serve release', '發球揮空', '發球放球時機'],
    passage: 'Coordinate your two hands. Release the shuttle as the racket comes forward so the cork and strings meet in the same place each time. If the cork has already fallen past your swing, start the release later.',
    learnerQuestion: 'When should I release the shuttle so my serve makes contact?',
    appliesWhen: 'A player can swing the serve but keeps missing the falling shuttle.',
    source: serving,
    section: 'Key learning points — timing the release',
  },
  {
    id: 'topic-open-racket-face',
    category: 'grip',
    title: 'Opening the racket face for a defensive shot',
    aliases: ['what is an open racket face', 'angle the strings upward', 'open the racket face to lift', '拍面朝上', '打開拍面'],
    passage: 'An open racket face has the strings tilted slightly towards the ceiling. Use that angle when you want a defensive return to climb over the net. Look at the direction the strings face as you meet the shuttle.',
    learnerQuestion: 'What does it mean to open the racket face for a defensive return?',
    appliesWhen: 'A coach asks for an open face and the player is unsure which way to angle the strings.',
    source: forehands,
    section: 'Keywords — Open face',
  },
  {
    id: 'topic-index-finger-position',
    category: 'grip',
    title: 'Where the index finger sits on the handle',
    aliases: ['index finger up the shaft', 'pointing my finger along the handle', 'where to put my index finger', '食指貼著拍桿', '食指伸直握拍'],
    passage: 'Check whether your index finger points straight along the back of the handle. Curl it loosely around the handle in a handshake grip. This leaves the racket easier to turn when the next shuttle calls for a different stroke.',
    learnerQuestion: 'Where should my index finger sit when I hold the racket?',
    appliesWhen: 'A player braces the shaft with a straight finger and struggles to change shots.',
    source: exploringShots,
    section: 'Common misconception — index finger position',
  },
  {
    id: 'topic-centre-string-contact',
    category: 'grip',
    title: 'Finding the centre of the strings',
    aliases: ['hitting the racket frame', 'forehand comes off the frame', 'middle of the strings', '球打到拍框', '擊球沒打到拍面中心'],
    passage: 'Meet the cork in the middle of the string bed on a forehand. Line the face up with your target and watch where the shuttle meets it. If it clips the frame, focus on finding the middle on your next contact.',
    learnerQuestion: 'Where on the racket should my forehand meet the shuttle?',
    appliesWhen: 'A forehand clips the edge of the racket and flies off in an unexpected direction.',
    source: beginnerForehand,
    section: 'Key learning points — forehand contact and direction',
  },
  {
    id: 'topic-underarm-backhand-swing',
    category: 'forecourt',
    title: 'The swing under a low backhand',
    aliases: ['underarm backhand swing', 'swing under a low backhand', 'U-shaped backhand swing', '反手下手揮拍', '反手挑球揮拍軌跡'],
    passage: 'For a low shuttle on the backhand side, let the elbow bend a little. The racket head dips and then rises through the shuttle, tracing a shallow U. That rising part of the swing is what takes the shuttle up.',
    learnerQuestion: 'What shape should the racket trace on an underarm backhand?',
    appliesWhen: 'A player jabs straight at a low shuttle and struggles to lift it on the backhand.',
    source: backhands,
    section: 'Key learning points — underarm backhand swing',
  },
  {
    id: 'topic-backhand-smash-defence',
    category: 'rearcourt',
    title: 'A compact backhand return against a smash',
    aliases: ['defend a smash on my backhand', 'backhand smash defence', 'short swing to return a smash', '反手接殺球', '反手擋殺'],
    passage: 'For a smash coming to your backhand, bring the forearm roughly level with the floor and present the racket head towards the approaching shuttle. Meet it with a quick movement and keep the follow-through short.',
    learnerQuestion: 'How should I prepare my racket to defend a smash on my backhand?',
    appliesWhen: 'A defender needs a quick backhand reply to a hard, descending shuttle.',
    source: smashReturn,
    section: 'Smash Abwehr, p. 7',
  },
  {
    id: 'topic-forehand-drive-swing',
    category: 'rearcourt',
    title: 'The sidearm swing for a forehand drive',
    aliases: ['forehand drive swing path', 'sidearm forehand drive', 'how to swing on a flat forehand', '正手平抽揮拍', '正手平抽擋動作'],
    passage: 'Set up beside the shuttle with a relaxed forehand grip. Swing as if throwing sideways and let the racket finish across your body. This gives a midcourt drive its flat path.',
    learnerQuestion: 'What swing should I use for a flat forehand drive?',
    appliesWhen: 'A player wants a flat forehand reply in a quick midcourt exchange.',
    source: ugaChapter('Badminton — Drive, Smash & Drop Shot', 'drivesmashanddropshot'),
    section: 'Drive',
  },
  {
    id: 'topic-clear-body-rotation',
    category: 'rearcourt',
    title: 'Turning through a forehand clear',
    aliases: ['using only my arm for a clear', 'shoulder rotation on a clear', 'turn my hips on a clear', '正手高遠球轉髖', '高遠球只靠手臂'],
    passage: 'Begin side-on with the non-racket foot in front. As you reach up for the forehand clear, use the free arm for balance and turn the hips and shoulders through the shot. The racket finishes across the body.',
    learnerQuestion: 'How do my hips and shoulders help with a forehand clear?',
    appliesWhen: 'A player keeps the torso still and tries to hit a deep clear entirely with the racket arm.',
    source: ugaChapter('Badminton — Forehand & Backhand Clear', 'forehandandbackhandclear'),
    section: 'Forehand Clear',
  },
  {
    id: 'topic-overhead-backhand-elbow',
    category: 'rearcourt',
    title: 'Preparing the elbow for an overhead backhand',
    aliases: ['elbow on an overhead backhand', 'high elbow for a backhand', 'my backhand contact is late', '反手過頂抬肘', '反手高遠球手肘'],
    passage: 'Raise the racket elbow as the shuttle approaches on your overhead backhand side. From there, use a short flick to meet the shuttle high and just ahead of you. Preparing with a low elbow leaves more lifting to do before contact.',
    learnerQuestion: 'Where should the racket elbow be before an overhead backhand?',
    appliesWhen: 'A player starts an overhead backhand with the elbow tucked down and reaches the shuttle late.',
    source: backhands,
    section: 'Key learning points — overarm backhand action',
  },
  {
    id: 'topic-jump-smash-contact',
    category: 'rearcourt',
    title: 'What the jump adds to a smash',
    aliases: ['why jump for a smash', 'jump smash contact height', 'benefit of a jump smash', '為什麼要跳殺', '跳殺擊球高度'],
    passage: 'A jump gives you a higher contact point for a smash. Time the stroke so you reach the shuttle high and a little in front while you are airborne. The extra height gives you a steeper route down into the opposite court.',
    learnerQuestion: 'What does jumping change about my smash contact?',
    appliesWhen: 'A learner is comparing a standing smash with a jump smash.',
    source: smashDefence,
    section: 'Key learning points and exit quiz — jump smash',
  },
  {
    id: 'topic-forehand-swing-space',
    category: 'rearcourt',
    title: 'Making room for a crowded forehand',
    aliases: ['forehand too close to my body', 'no room to swing my forehand', 'shuttle jams my forehand', '正手擊球太靠近身體', '正手揮拍空間不足'],
    passage: 'Watch where the shuttle is travelling and adjust your position before you swing. Leave room beside your racket shoulder for the arm and racket to pass through. If the shuttle keeps crowding your shoulder, change where you stand relative to its path.',
    learnerQuestion: 'How can I make room when a forehand comes too close to my body?',
    appliesWhen: 'A shuttle arrives tight against the racket shoulder and jams the forehand swing.',
    source: forehands,
    section: 'Key learning points — space for a clean forehand contact',
  },
];
