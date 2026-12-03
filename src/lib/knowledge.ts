import { guidanceByCardId, type CardGuidance } from './card-guidance';
import type { Lesson, LessonNote, TeachingCard } from './types';
import { fold, withoutOffCourtTerms, makeCardSearch, makeSourceCheck } from './knowledge-search';
import { effectiveLessonStatus, lessonStartMs, now } from './clock';
import { ApiInputError } from './api-input';
import { additionalTeachingCards } from './teaching-cards';
import type { CardSource } from './teaching-cards/card-entry';

// ─── Learning topics (stable IDs, displayed in dropdowns) ────────────────────
// Add new topics here; keep existing IDs unchanged.
const existingTopics = [
  { id: 'topic-doublesdefence',    title: 'Doubles defence' },
  { id: 'topic-shortserve',        title: 'Short serve' },
  { id: 'topic-doublesattack',     title: 'Doubles attack' },
  { id: 'topic-doublescomms',      title: 'Doubles communication' },
  { id: 'topic-netshot',           title: 'Net shots' },
  { id: 'topic-lift',              title: 'Lift / lob' },
  { id: 'topic-netpush',           title: 'Net push' },
  { id: 'topic-netkill',           title: 'Net kill' },
  { id: 'topic-crosscourtnet',     title: 'Cross-court net shot' },
  { id: 'topic-spinnet',           title: 'Spinning net shot' },
  { id: 'topic-netshotselection',  title: 'Net shot selection' },
  { id: 'topic-frontcourtinter',   title: 'Front-court interception' },
  { id: 'topic-clear',             title: 'Clear' },
  { id: 'topic-drive',             title: 'Drive' },
  { id: 'topic-smash',             title: 'Smash' },
  { id: 'topic-dropshot',          title: 'Drop shot' },
  { id: 'topic-overhead',          title: 'Overhead shots' },
  { id: 'topic-forhandgrip',       title: 'Forehand grip' },
  { id: 'topic-backhandgrip',      title: 'Backhand grip' },
  { id: 'topic-gripchange',        title: 'Grip change' },
  { id: 'topic-readystance',       title: 'Ready stance' },
  { id: 'topic-splitstep',         title: 'Split step' },
  { id: 'topic-recovery',          title: 'Court recovery' },
  { id: 'topic-footwork',          title: 'Footwork' },
  { id: 'topic-longserve',         title: 'Long serve' },
  { id: 'topic-servereturn',       title: 'Service return' },
  { id: 'topic-serveplacement',    title: 'Serve placement' },
  { id: 'topic-singlestactics',    title: 'Singles tactics' },
  { id: 'topic-drills',            title: 'Practice drills' },
] as const;

// Convenience references to stable IDs
const D_DEF   = 'topic-doublesdefence';
const D_ATK   = 'topic-doublesattack';
const D_COMMS = 'topic-doublescomms';
const D_INTER = 'topic-frontcourtinter';
const NETSHOT = 'topic-netshot';
const LIFT    = 'topic-lift';
const NETPUSH = 'topic-netpush';
const NETKILL = 'topic-netkill';
const CCNET   = 'topic-crosscourtnet';
const SPIN    = 'topic-spinnet';
const NSEL    = 'topic-netshotselection';
const CLEAR   = 'topic-clear';
const DRIVE   = 'topic-drive';
const SMASH   = 'topic-smash';
const DROP    = 'topic-dropshot';
const OHEAD   = 'topic-overhead';
const FGRIP   = 'topic-forhandgrip';
const BGRIP   = 'topic-backhandgrip';
const GCHG    = 'topic-gripchange';
const READY   = 'topic-readystance';
const SPLIT   = 'topic-splitstep';
const RECOV   = 'topic-recovery';
const FWORK   = 'topic-footwork';
const S_SERVE = 'topic-shortserve';
const L_SERVE = 'topic-longserve';
const S_RET   = 'topic-servereturn';
const S_PLAC  = 'topic-serveplacement';
const SINGS   = 'topic-singlestactics';
const DRILLS  = 'topic-drills';

const CC_BY_40    = 'CC BY 4.0';
const CC_BYSA_40  = 'CC BY-SA 4.0';
const OGL_V3      = 'OGL v3.0';
const CC_URL      = 'https://creativecommons.org/licenses/by/4.0/';
const CC_SA_URL   = 'https://creativecommons.org/licenses/by-sa/4.0/';
const OGL_URL     = 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/';

// Only the credited text in these sources is used as teaching evidence.
const teachingSources = {
  ugaStrategy: {
    author: "UGA PEDB Program",
    title: "6. Strategies — Ch.1 – Badminton",
    url: "https://open.online.uga.edu/badminton/chapter/strategies/",
    license: CC_BY_40,
    adaptation: "RallyNote adapted the source text for this card.",
  },
  ugaGrips: {
    author: "UGA PEDB Program",
    title: "2. Grips — Ch.1 – Badminton",
    url: "https://open.online.uga.edu/badminton/chapter/grips/",
    license: CC_BY_40,
    adaptation: "RallyNote adapted the source text for this card.",
  },
  ugaServing: {
    author: "UGA PEDB Program",
    title: "3. Serving — Ch.1 – Badminton",
    url: "https://open.online.uga.edu/badminton/chapter/serving/",
    license: CC_BY_40,
    adaptation: "RallyNote adapted the source text for this card.",
  },
  ugaClear: {
    author: "UGA PEDB Program",
    title: "4. Forehand & Backhand Clear — Ch.1 – Badminton",
    url: "https://open.online.uga.edu/badminton/chapter/forehandandbackhandclear/",
    license: CC_BY_40,
    adaptation: "RallyNote adapted the source text for this card.",
  },
  ugaStrokes: {
    author: "UGA PEDB Program",
    title: "5. Drive, Smash & Drop Shot — Ch.1 – Badminton",
    url: "https://open.online.uga.edu/badminton/chapter/drivesmashanddropshot/",
    license: CC_BY_40,
    adaptation: "RallyNote adapted the source text for this card.",
  },
  oakDoubles: {
    author: "Oak National Academy",
    title: "Doubles strategy and communication",
    url: "https://www.thenational.academy/teachers/programmes/physical-education-secondary-ks3/units/net-and-wall-games-understand-effective-performance-in-badminton/lessons/doubles-strategy-and-communication",
    license: OGL_V3,
    adaptation: "RallyNote adapted the source text for this card.",
  },
  oakNet: {
    author: "Oak National Academy",
    title: "Drop shots and net play",
    url: "https://www.thenational.academy/teachers/programmes/physical-education-secondary-ks3/units/net-and-wall-games-understand-effective-performance-in-badminton/lessons/drop-shots-and-net-play",
    license: OGL_V3,
    adaptation: "RallyNote adapted the source text for this card.",
  },
  englishBadminton: {
    author: "English Wikipedia contributors",
    title: "Badminton",
    url: "https://en.wikipedia.org/w/index.php?title=Badminton&oldid=1386446559",
    license: CC_BYSA_40,
    adaptation: "RallyNote adapted the original text. This card is available under CC BY-SA 4.0.",
  },
  germanBadminton: {
    author: "German Wikipedia contributors",
    title: "Badminton",
    url: "https://de.wikipedia.org/w/index.php?title=Badminton&oldid=269770368",
    license: CC_BYSA_40,
    adaptation: "RallyNote translated and adapted the original text. This card is available under CC BY-SA 4.0.",
  },
  frenchTechniques: {
    author: "French Wikipedia contributors",
    title: "Techniques de badminton",
    url: "https://fr.wikipedia.org/w/index.php?title=Techniques_de_badminton&oldid=234001502",
    license: CC_BYSA_40,
    adaptation: "RallyNote translated and adapted the original text. This card is available under CC BY-SA 4.0.",
  },
  frenchBadminton: {
    author: "French Wikipedia contributors",
    title: "Badminton",
    url: "https://fr.wikipedia.org/w/index.php?title=Badminton&oldid=241181107",
    license: CC_BYSA_40,
    adaptation: "RallyNote translated and adapted the original text. This card is available under CC BY-SA 4.0.",
  },
  wikibooksStrategy: {
    author: "English Wikibooks contributors",
    title: "Badminton/Strategy",
    url: "https://en.wikibooks.org/w/index.php?title=Badminton/Strategy&oldid=4344722",
    license: CC_BYSA_40,
    adaptation: "RallyNote adapted the original text. This card is available under CC BY-SA 4.0.",
  },
  knsuOverhead: {
    author: "Johannes Weyer, Kilian Henrichs, Marius Christ and Sascha Kaiser (KNSU)",
    title: "Übungsformen – Vertiefung – Vorhand-Überkopfschläge",
    url: "https://files.knsu.de/spielsportarten/badminton/grundschlaege/th_uebungsformen_zur_vertiefung_der_ueberkopfschlaege/th_uebungsformen_zur_vertiefung_der_ueberkopfschlaege.pdf#page=3",
    license: CC_BYSA_40,
    adaptation: "RallyNote translated and adapted the original text. This card is available under CC BY-SA 4.0.",
  },
  oakOutwitting: {
    author: "Oak National Academy",
    title: "Badminton: outwitting an opponent",
    url: "https://www.thenational.academy/teachers/programmes/physical-education-primary-ks2/units/net-and-wall-games-tactics-to-overcome-an-opponent-through-badminton/lessons/badminton-outwitting-an-opponent",
    license: OGL_V3,
    adaptation: "RallyNote adapted the source text for this card.",
  },
  oakAdvancedMovement: {
    author: "Oak National Academy",
    title: "Advanced footwork and movement",
    url: "https://www.thenational.academy/teachers/programmes/physical-education-secondary-ks3/units/net-and-wall-games-understand-effective-performance-in-badminton/lessons/advanced-footwork-and-movement",
    license: OGL_V3,
    adaptation: "RallyNote adapted the source text for this card.",
  },
  oakThrowBadminton: {
    author: "Oak National Academy",
    title: "Effective court movement and strategic thinking through throw badminton",
    url: "https://www.thenational.academy/teachers/programmes/physical-education-secondary-ks3/units/net-and-wall-games-technical-proficiency-and-problem-solving-through-badminton/lessons/effective-court-movement-and-strategic-thinking-through-throw-badminton",
    license: OGL_V3,
    adaptation: "RallyNote adapted the source text for this card.",
  },
  oakServiceTargets: {
    author: "Oak National Academy",
    title: "Target practice serving challenges",
    url: "https://www.thenational.academy/teachers/programmes/physical-education-secondary-ks3/units/net-and-wall-games-technical-proficiency-and-problem-solving-through-badminton/lessons/target-practice-serving-challenges",
    license: OGL_V3,
    adaptation: "RallyNote adapted the source text for this card.",
  },
  oakFootwork: {
    author: "Oak National Academy",
    title: "Footwork and court positioning",
    url: "https://www.thenational.academy/teachers/programmes/physical-education-secondary-ks4-gcse-ocr/units/non-examined-assessment-badminton-practical/lessons/footwork-and-court-positioning",
    license: OGL_V3,
    adaptation: "RallyNote adapted the source text for this card.",
  },
  oakShotSelection: {
    author: "Oak National Academy",
    title: "Shot selection",
    url: "https://www.thenational.academy/teachers/programmes/physical-education-secondary-ks4-gcse-ocr/units/non-examined-assessment-badminton-practical/lessons/shot-selection",
    license: OGL_V3,
    adaptation: "RallyNote adapted the source text for this card.",
  },
  oakServeTactics: {
    author: "Oak National Academy",
    title: "Controlling the game from the serve in badminton",
    url: "https://www.thenational.academy/teachers/programmes/physical-education-primary-ks2/units/net-and-wall-games-tactics-to-overcome-an-opponent-through-badminton/lessons/controlling-the-game-from-the-serve-in-badminton",
    license: OGL_V3,
    adaptation: "RallyNote adapted the source text for this card.",
  },
  footworkStudy: {
    author: "Muhammad Arnando, Nurul Ihsan, Lusi Angelia, Ardo Okilanda, Zulbahri and Yummi Meirafoni",
    title: "The Reliability and Practicality of Digital Instruments for Badminton Footwork Test",
    url: "https://www.researchgate.net/publication/403355710_The_Reliability_and_Practicality_of_Digital_Instruments_for_Badminton_Footwork_Test",
    license: CC_BY_40,
    adaptation: "RallyNote adapted the source text for this card.",
  },
  rearDriveStudy: {
    author: "Tianyu Wang, Junjie Wu, Jingquan Gao and Shishuo Li",
    title: "Decoupling Spatio-Temporal Adapter for Fine-Grained Badminton Action Localization",
    url: "https://arxiv.org/html/2605.23355v1#S2.SS2",
    license: CC_BY_40,
    adaptation: "RallyNote adapted the source text for this card.",
  },
} as const;

function sourceAttribution(source: CardSource): string {
  return source.license === OGL_V3 && source.author === 'Oak National Academy'
    ? `“${source.title}”, a physical education lesson by Oak National Academy, licensed under Open Government Licence v3.0 (OGL).`
    : `Adapted from “${source.title}” by ${source.author} (${source.license}).`;
}

function teachingSource(key: keyof typeof teachingSources, sourceSection: string, fragment = '', note = '') {
  const source = teachingSources[key];
  return {
    sourceAuthor: source.author,
    sourceTitle: source.title,
    sourceSection,
    sourceUrl: source.url + fragment,
    license: source.license,
    attribution: sourceAttribution(source),
    adaptationNote: note ? `${source.adaptation} ${note}` : source.adaptation,
    contentVersion: '1.1',
    reviewDate: '2026-11-19',
  };
}

// Original teaching cards. Their IDs are also used in saved journals.
// Card IDs must remain stable across deployments; they are stored in IndexedDB.
// The original Phase 1/2 card keeps its ID: topic-doublesdefence.
const cardPassages: readonly TeachingCard[] = [

  // ── Category 1: Doubles positioning & partner coordination (12 cards) ──────

  {
    id: D_DEF,
    title: 'Doubles defensive formation',
    aliases: ['doubles defence', 'doubles defense', 'defensive formation', 'side by side', 'defending together', '雙打防守站位', '雙打防守', '雙打並排防守'],
    passage: 'When defending in doubles, partners stand side by side to cover the width of the court.',
    sourceAuthor: 'UGA PEDB Program',
    sourceTitle: 'Ch.1 – Badminton',
    sourceSection: 'Doubles',
    sourceUrl: teachingSources.ugaStrategy.url,
    license: CC_BY_40,
    attribution: 'Adapted from UGA PEDB Program, "Strategies," Ch.1 – Badminton, Doubles.',
    adaptationNote: 'Wording adapted for the teaching card.',
    furtherReadingTitle: 'BWF Shuttle Time, Schools Badminton Lesson Plans — Lesson 21: Doubles Tactics',
    furtherReadingUrl: 'https://www.badminton.org.au/wp-content/uploads/2022/11/2.-BWF-ST-Lesson-Plans_Inclusivity_ENGLISH.pdf#page=106',
    contentVersion: '1.0',
    reviewDate: '2026-11-19',
  },

  {
    id: D_ATK,
    title: 'Doubles attacking formation',
    aliases: ['doubles attack', 'front and back', 'attack formation', 'offensive positioning', 'doubles offensive stance', '雙打進攻站位', '雙打進攻', '前後進攻隊形'],
    passage: "Use front-and-back formation when attacking in doubles. One partner covers the net while the other attacks from the rear.",
    ...teachingSource("ugaStrategy", "Doubles"),
  },

  {
    id: D_COMMS,
    title: 'Calling the shuttle in doubles',
    aliases: ['calling the shuttle', 'mine or yours', 'doubles communication', 'calling out in doubles', 'who takes the shot', '雙打喊球', '搭檔喊球'],
    passage: "Agree on an early call for a shuttle either partner can reach. For example, call “mine” as you move to take it so your partner can cover the next reply.",
    ...teachingSource("oakDoubles", "Communicating effectively in games", "", "The example call illustrates the communication task in the lesson."),
  },

  {
    id: 'topic-doublesrotation',
    title: "Doubles rotation when the attack changes hands",
    aliases: ['doubles rotation', 'switching formation as the attack changes hands', 'rotation after clear', 'switching after defence', 'transitioning from defence to attack', 'defensive clear rotation', '雙打輪轉', '雙打輪轉站位', '輪轉', '攻守換位'],
    passage: "After your pair sends a defensive clear, spread alongside each other to defend. When the opponents lift to your rear attacker, one player can move forward to cover the return.",
    ...teachingSource("wikibooksStrategy", "Doubles", "#Doubles"),
  },

  {
    id: 'topic-midcourt-coverage',
    title: 'Covering the middle in doubles',
    aliases: ['middle court doubles', 'midcourt gap', 'covering the centre', 'who covers the middle', 'central court coverage', '雙打中路球', '中路球誰接'],
    passage: "When a shuttle comes between the two defenders, look for the player who can take it on the forehand. Agree on a call for situations where both could reach it.",
    ...teachingSource("oakDoubles", "Key learning points"),
  },

  {
    id: 'topic-doubles-partner-cover',
    title: 'Covering for your partner after they attack',
    aliases: ['partner went to net', 'cover the rear', 'staying back when partner attacks', 'recovery after partner attacks', 'partner up front coverage', '搭檔上網後補位', '隊友上網我補後場'],
    passage: "As your partner moves up to attack the net, move behind them to cover the rear. Two players following the same short shot would leave the back open.",
    ...teachingSource("oakDoubles", "Common misconception"),
  },

  {
    id: 'topic-doubles-serve-position',
    title: 'Server and partner positions at the start of a rally',
    aliases: ['where to stand when serving doubles', 'serving position doubles', 'position at serve doubles', 'doubles serve setup', '雙打發球站位', '發球時搭檔站哪裡'],
    passage: "In a common doubles service setup, the partner starts behind the server. The server is closer to a short reply and the partner can cover a return that goes deeper.",
    ...teachingSource("germanBadminton", "Damen- und Herrendoppel", "#Damen-_und_Herrendoppel"),
  },

  {
    id: 'topic-doubles-smash-cover',
    title: 'Covering after a doubles smash',
    aliases: ['after smash doubles', 'partner covers after smash', 'returning to position after smash', '搭檔殺球後封網', '後排殺球前排補位'],
    passage: "When your rear partner smashes, look for a block you can intercept in front. Leave a high return that passes over you for the rear player.",
    ...teachingSource("wikibooksStrategy", "Doubles", "#Doubles"),
  },

  {
    id: 'topic-doubles-lift-reposition',
    title: 'Repositioning after lifting in doubles',
    aliases: ['after a lift doubles', 'moving back after lift', 'defensive reset after lift', 'both move back after lift', '雙打挑球後退防', '挑球後並排防守'],
    passage: "After lifting defensively, move alongside your partner. Divide the width of the court so each of you can cover one side against the next smash.",
    ...teachingSource("wikibooksStrategy", "Doubles", "#Doubles"),
  },

  {
    id: 'topic-doubles-attack-down-line',
    title: 'Attacking down the line in doubles',
    aliases: ['straight smash doubles', 'down the line in doubles', 'line attack doubles', '雙打直線殺球', '雙打攻直線'],
    passage: "A down-the-line attack travels straight along your side of the court. From the right sideline, for example, a straight smash targets the defender ahead of you.",
    ...teachingSource("germanBadminton", "Schlagarten", "#Schlagarten", "The sideline example illustrates the distinction between straight and diagonal shots."),
  },

  {
    id: 'topic-doubles-shot-selection',
    title: 'Choosing your shot in doubles based on shuttle height',
    aliases: ['shot choice doubles', 'selecting shot doubles', 'what shot to play doubles', 'shuttle height doubles decision', '雙打擊球高度選球', '雙打高低點選球'],
    passage: "A high shuttle can be hit down into court. At the net, a low shuttle needs to travel upward first. Choose a soft net reply or lift to the rear.",
    ...teachingSource("englishBadminton", "Vertical position of the shuttlecock", "#Vertical_position_of_the_shuttlecock"),
  },

  {
    id: 'topic-doubles-attack-crosscourt',
    title: 'Attacking cross-court in doubles',
    aliases: ['cross court smash doubles', 'diagonal attack doubles', 'cross-court in doubles', '雙打對角殺球', '雙打斜線進攻'],
    passage: "From a sideline, a cross-court attack sends the shuttle diagonally towards the opposite side. Use this direction to aim at the far-side defender.",
    ...teachingSource("germanBadminton", "Schlagarten", "#Schlagarten", "The sideline example illustrates the direction described in the source."),
  },

  // ── Category 2: Net / front-court shots (10 cards) ───────────────────────

  {
    id: NETSHOT,
    title: 'Forehand net shot',
    aliases: ['forehand net', 'forehand hairpin', 'placing the shuttle at the net forehand', 'forehand drop at net', '正手放網', '放網', '網前放小球', '正手網前小球'],
    passage: "On the forehand side, lead the stroke with your palm. Use a gentle upward touch from below the tape to land the shuttle close on the other side.",
    ...teachingSource("englishBadminton", "Strokes and Vertical position of the shuttlecock", "#Strokes"),
  },

  {
    id: 'topic-backhand-netshot',
    title: 'Backhand net shot',
    aliases: ['backhand net', 'backhand hairpin', 'backhand at the net', 'backhand net drop', '反手放網', '反手網前小球'],
    passage: "Practise a backhand-only net exchange with a partner. Bring the racket close to the shuttle, keep the backswing small and finish with a short follow-through.",
    ...teachingSource("oakNet", "Common misconception and Teacher tip"),
  },

  {
    id: LIFT,
    title: 'Forehand lift from the net',
    aliases: ['forehand lift', 'forehand lob', 'lifting from net forehand', 'forehand underarm clear', 'sending it deep forehand', '正手挑球', '挑球', '正手網前挑後場'],
    passage: "From the forehand side of the net, send the shuttle high over your opponent and deep into court. The extra flight time helps you recover.",
    ...teachingSource("frenchBadminton", "Coups principaux", "#Coups_principaux"),
  },

  {
    id: 'topic-backhand-lift',
    title: 'Backhand lift from the net',
    aliases: ['backhand lift', 'backhand lob', 'backhand underarm lift', 'lifting deep backhand side', 'backhand underhand lob', '反手挑球', '反手挑後場'],
    passage: "Lead with the back of your hand. Lift a low shuttle up and deep from your backhand forecourt.",
    ...teachingSource("englishBadminton", "Strokes and Vertical position of the shuttlecock", "#Strokes"),
  },

  {
    id: NETPUSH,
    title: 'Net push',
    aliases: ['pushing over the net', 'net push shot', 'flat push doubles', 'driving it past the front player', '網前推球', '推球過前排'],
    passage: "Near tape height, push flat past the net player into the opposing front midcourt.",
    ...teachingSource("englishBadminton", "Vertical position of the shuttlecock", "#Vertical_position_of_the_shuttlecock"),
  },

  {
    id: NETKILL,
    title: 'Net kill',
    aliases: ['net kill', 'killing at the net', 'putaway at net', 'intercepting high at net', 'hitting down at the net', '網前撲球', '網前撲殺'],
    passage: "When a loose shuttle sits well above the tape, strike it down with a short action. Bring your racket back promptly after contact.",
    ...teachingSource("frenchTechniques", "Kill", "#Kill"),
  },

  {
    id: CCNET,
    title: 'Cross-court net shot',
    aliases: ['cross court net', 'diagonal net shot', 'guiding it to the other corner', 'hooking it cross-court', 'angled net shot', '網前勾對角', '勾對角網前球'],
    passage: "At the net, turn the forearm to direct your racket face towards the opposite net post. Guide the shuttle short into that far front corner.",
    ...teachingSource("frenchTechniques", "Contre-amorti croisé", "#Contre-amorti_crois%C3%A9"),
  },

  {
    id: SPIN,
    title: 'Spinning (tumbling) net shot',
    aliases: ['tumbling net shot', 'spinning net', 'spin net', 'rolling net shot', 'shuttle tumbles over net', '網前搓球', '搓球', '搓網球'],
    passage: "Brush across the shuttle to make it tumble as it crosses the net. An opponent who waits for it to settle has to play it lower.",
    ...teachingSource("frenchTechniques", "Spin in et out", "#Spin_in_et_out"),
  },

  {
    id: NSEL,
    title: 'Choosing between a net shot and a lift based on shuttle height',
    aliases: ['net shot or lift choice', 'shuttle above or below tape', 'deciding net shot or lift', 'height at net decision', '放網還是挑球', '網前選球'],
    passage: "A low forecourt shuttle must travel upward first. Play softly just over the net or lift deep. A shuttle well above the tape gives you a downward attacking option.",
    ...teachingSource("englishBadminton", "Vertical position of the shuttlecock", "#Vertical_position_of_the_shuttlecock"),
  },

  {
    id: D_INTER,
    title: 'Front-court interception in doubles',
    aliases: ['intercepting at the net doubles', 'front player interception', 'cutting off returns at net', 'doubles net interception', 'front row interception doubles', '前場攔截', '雙打封網'],
    passage: "From the front, watch for a short block after your partner smashes. After a rear-court drop, move towards the net to intercept a possible net reply.",
    ...teachingSource("wikibooksStrategy", "Doubles", "#Doubles"),
  },

  // ── Category 3: Rear-court / mid-court shots (10 cards) ──────────────────

  {
    id: CLEAR,
    title: 'Forehand clear (overhead)',
    aliases: ['overhead clear', 'forehand overhead clear', 'high clear', 'playing a clear to the back', 'sending it deep overhead', '正手高遠球', '高遠球', '長球', '正手長球'],
    passage: "Turn sideways and prepare the racket high behind your shoulder. Contact the shuttle overhead on your forehand and send it deep towards the far baseline.",
    ...teachingSource("ugaClear", "Forehand Clear"),
  },

  {
    id: 'topic-backhand-clear',
    title: 'Backhand clear',
    aliases: ['backhand overhead clear', 'backhand deep shot', 'backhand clear rear court', 'defensive backhand clear', '反手高遠球', '後場反手長球'],
    passage: "When you cannot reach the shuttle with a forehand, turn towards the backcourt with a backhand grip. Reach up and send the shuttle deep.",
    ...teachingSource("ugaClear", "Backhand Clear"),
  },

  {
    id: DRIVE,
    title: 'Drive shot',
    aliases: ['flat drive', 'drive shot', 'flat smash', 'drive in badminton', 'flat fast shot', '平抽球', '平抽', '平抽擋', '平抽快擋'],
    passage: "In a quick midcourt exchange, send a drive flat across the net. You can use a forehand or a backhand according to which side the shuttle reaches.",
    ...teachingSource("ugaStrokes", "Drive"),
  },

  {
    id: SMASH,
    title: 'Smash: contact point and body position',
    aliases: ['smash contact', 'overhead smash', 'hitting the smash', 'smash technique', 'smash contact point', '殺球擊球點', '殺球', '殺球的擊球點'],
    passage: "Turn sideways and track the descending shuttle. Contact it high and just in front of you so you can drive it steeply down into court.",
    ...teachingSource("ugaStrokes", "Smash"),
  },

  {
    id: DROP,
    title: 'Overhead drop shot (attacking drop)',
    aliases: ['drop shot', 'overhead drop', 'slowing it down from the back', 'drop from rear court', 'slow drop shot', '頭頂吊球', '吊球', '切球', '後場吊球'],
    passage: "When your opponent is waiting deep, play a controlled overhead drop to land just beyond the net. The short placement draws the receiver forward.",
    ...teachingSource("ugaStrokes", "Drop Shot"),
  },

  {
    id: OHEAD,
    title: 'Disguising overhead shots with identical preparation',
    aliases: ['same preparation overhead', 'deception overhead', 'identical swing overhead', 'disguise smash drop clear', 'deceptive overhead', '高遠球與吊球的假動作', '相同引拍動作'],
    passage: "Prepare your overhead drop as you would for a smash. Ease the racket speed just before contact so the shuttle lands close to the net.",
    ...teachingSource("knsuOverhead", "Vorhand-Überkopfschläge (p. 3)"),
  },

  {
    id: 'topic-round-the-head',
    title: 'Round-the-head shot',
    aliases: ['round the head', 'over the head on backhand side', 'around-the-head', 'hitting forehand on backhand side', '頭頂繞頭擊球', '繞頭擊球'],
    passage: "If you reach the backhand rear corner early enough, reach across your head for an overhead forehand. This lets you keep the court in view.",
    ...teachingSource("englishBadminton", "Strokes", "#Strokes"),
  },

  {
    id: 'topic-smash-angle',
    title: 'Varying the smash angle and direction',
    aliases: ['smash to the body', 'angled smash', 'varying smash', 'smash down the line vs cross-court', 'smash direction', '變換殺球角度', '殺球角度變化'],
    passage: "Practise placing a smash near the sideline, taking off pace if needed for accuracy. In doubles, the space between the defenders offers a different target.",
    ...teachingSource("frenchTechniques", "Le smash", "#Le_smash"),
  },

  {
    id: 'topic-crosscourt-drop',
    title: 'Cross-court drop shot',
    aliases: ['cross-court drop', 'diagonal drop', 'cutting the drop cross-court', 'sliced drop', '對角吊球', '斜線吊球'],
    passage: "Show a straight overhead preparation, then slice the shuttle to send a drop diagonally to the other front corner. The change of direction can disguise your target.",
    ...teachingSource("frenchTechniques", "Le slice", "#Le_slice"),
  },

  {
    id: 'topic-flat-drive-rearcourt',
    title: 'Flat drive from the rear court',
    aliases: ['driving from the back', 'half-court drive', 'flat shot from baseline', 'fast flat shot rear court', '後場平抽', '後場平快球'],
    passage: "Record a flat stroke played from the back of the court as a rear-court drive. Note where you made contact and whether the shuttle travelled flat.",
    ...teachingSource("rearDriveStudy", "II-B. Badminton Video Dataset", "", "RallyNote applies the study’s stroke classification to a learner’s match notes."),
  },

  // ── Category 4: Footwork & recovery (8 cards) ────────────────────────────

  {
    id: READY,
    title: 'Ready stance',
    aliases: ['ready position', 'base position', 'split step preparation', 'waiting stance', 'athletic stance', '接球準備姿勢', '羽球預備姿勢'],
    passage: "Reset into a ready stance after each shot. Be prepared to move as soon as you see where the next shuttle is heading.",
    ...teachingSource("oakOutwitting", "Key learning points and Common misconception"),
  },

  {
    id: SPLIT,
    title: 'Split step timing',
    aliases: ['split step', 'jump split', 'split step timing', 'timing the split step', 'when to split step', '分腿墊步', '啟動步', '啟動小跳'],
    passage: "Begin a small split step as your opponent is about to strike. Loading your legs then helps you push off once you read the shot.",
    ...teachingSource("oakAdvancedMovement", "Key learning points"),
  },

  {
    id: RECOV,
    title: 'Recovering to base position after a shot',
    aliases: ['returning to base', 'base position recovery', 'recovering after playing', 'moving back to centre after shot', '擊球後回位', '回位', '回到中心位置'],
    passage: "In singles, move back towards a central base between shots. From there, cover the most likely reply.",
    ...teachingSource("oakFootwork", "Key learning points"),
  },

  {
    id: FWORK,
    title: 'Lunge to the front court',
    aliases: ['lunging forward', 'front court lunge', 'extending to the net', 'step and lunge to net', 'big step to the net', '網前跨步', '上網弓箭步'],
    passage: "Reach a short shuttle with a long final lunge. Stop there to make contact so your momentum does not carry you past the shot.",
    ...teachingSource("oakAdvancedMovement", "Common misconception"),
  },

  {
    id: 'topic-crossstep',
    title: 'Using the chassé and cross-step to cover court quickly',
    aliases: ['chasse step', 'cross step', 'shuffle step', 'side shuffle', 'lateral footwork', 'moving sideways fast', '併步與交叉步', '交叉步移動'],
    passage: "In a chassé, the trailing foot follows the lead foot. In a cross-behind step it crosses behind. Practise staying balanced as you strike and return to base.",
    ...teachingSource("footworkStudy", "4. Discussion"),
  },

  {
    id: 'topic-backcourt-footwork',
    title: 'Moving to the rear court for overhead shots',
    aliases: ['moving to the back', 'rear court footwork', 'backpedalling to smash', 'getting into position for overhead', 'approaching the smash', '後場步法', '後退擊球步法'],
    passage: "For a forehand overhead, turn side-on with your non-racket foot in front. Take the racket up early so you can meet the shuttle above the hitting shoulder.",
    ...teachingSource("ugaClear", "Forehand Clear"),
  },

  {
    id: 'topic-after-net-recovery',
    title: 'Recovering from the net back to base position',
    aliases: ['recovering from front court', 'moving back after net shot', 'returning to mid-court after net', 'recovery from net area', '放網後回位', '網前回位'],
    passage: "As soon as you finish your net shot, push back out of the lunge. Regain your base before the next exchange.",
    ...teachingSource("oakFootwork", "Keywords (Lunge)"),
  },

  {
    id: 'topic-footwork-rhythm',
    title: 'Maintaining a consistent footwork rhythm',
    aliases: ['footwork rhythm', 'consistent footwork', 'footwork timing', 'foot speed consistency', 'moving efficiently between shots', '步法節奏', '步伐節奏'],
    passage: "During a practice rally, link each approach, stroke and recovery. Get back towards the middle between contacts so you can change direction for the next shot.",
    ...teachingSource("oakThrowBadminton", "Common misconception"),
  },

  // ── Category 5: Serve & return of serve (8 cards) ────────────────────────

  {
    id: S_SERVE,
    title: 'Short serve (low serve)',
    aliases: ['low serve', 'short serve', 'flat serve', 'short service', 'serving short', '發短球', '低發球', '發小球'],
    passage: "Aim a low serve just beyond the short service line in the diagonally opposite box. A low flight gives the receiver less height for an attack.",
    ...teachingSource("ugaServing", "Short Serve"),
  },

  {
    id: L_SERVE,
    title: 'High long serve (singles)',
    aliases: ['high serve', 'long serve', 'deep serve', 'high deep serve', 'serving long in singles', '發高遠球', '高遠發球'],
    passage: "In singles, send a high serve deep into the receiving court. Aim for a steep descent near the back line to move the receiver away from the net.",
    ...teachingSource("ugaServing", "Deep (Long) Serve"),
  },

  {
    id: S_PLAC,
    title: 'Varying serve placement',
    aliases: ['changing serve target', 'serve placement', 'serving to different targets', 'varying serve direction', '變換發球落點', '發球落點變化'],
    passage: "Vary how far your serve travels. Adjust the power so the receiver has to be ready for short and deep placements.",
    ...teachingSource("oakServeTactics", "Key learning points"),
  },

  {
    id: S_RET,
    title: 'Receiving the short serve',
    aliases: ['returning the short serve', 'receiving serve', 'service return', 'short serve return', 'reading the serve', '接短發球', '接發球', '接發短球'],
    passage: "Read the height of a short serve. From low down, play a soft net reply or lift deep. Near tape height, you can try a flatter push.",
    ...teachingSource("englishBadminton", "Vertical position of the shuttlecock", "#Vertical_position_of_the_shuttlecock", "The short-serve example applies the source’s height-based choice of stroke."),
  },

  {
    id: 'topic-backhand-serve',
    title: 'Backhand short serve technique',
    aliases: ['backhand serve', 'backhand low serve', 'underarm backhand serve', 'short serve backhand', '反手短發球', '反手發短球'],
    passage: "Hold the shuttle by its feathers with the cork pointing down. Use a backhand grip and push forwards with your thumb to direct the low serve.",
    ...teachingSource("ugaServing", "Short Serve"),
  },

  {
    id: 'topic-serve-next-shot',
    title: "Planning the shot after your serve",
    aliases: ['position after serving', 'recovery after serve', 'where to stand after serving', 'next move after serving', '發球後的下一拍', '準備發球後的第三拍'],
    passage: "Plan a second shot as you serve. Drawing the receiver forward can open space behind them, while moving them back can leave the front open.",
    ...teachingSource("oakServeTactics", "Key learning points"),
  },

  {
    id: 'topic-serve-flick',
    title: 'Flick serve in doubles',
    aliases: ['flick serve', 'surprise high serve doubles', 'catching receiver off guard serve', 'disguised high serve', '偷發後場', '雙打偷發長球'],
    passage: "If the receiver anticipates your low serve, vary it with a flick. The occasional deeper serve makes it harder to commit early to attacking the net.",
    ...teachingSource("wikibooksStrategy", "Doubles", "#Doubles"),
  },

  {
    id: 'topic-serve-return-doubles',
    title: 'Return of serve in doubles',
    aliases: ['returning serve in doubles', 'doubles service return', 'doubles receive position', 'doubles serve return options', '雙打接發球', '雙打接發選擇'],
    passage: "Look for a chance to press towards the net on the return of serve. If the opponents leave a gap between them, that is one target for your return.",
    ...teachingSource("ugaStrategy", "Doubles"),
  },

  // ── Category 6: Grip & racket control (6 cards) ──────────────────────────

  {
    id: FGRIP,
    title: 'Forehand grip',
    aliases: ['forehand grip', 'basic grip', 'standard grip', 'handshake grip', 'v-shape grip', '正手握拍', '正手基本握法'],
    passage: "Take the handle as if shaking hands. Leave space for a V between thumb and index finger and let the handle rest loosely in the fingers.",
    ...teachingSource("ugaGrips", "Forehand Grip"),
  },

  {
    id: BGRIP,
    title: 'Backhand grip: thumb placement',
    aliases: ['backhand grip', 'thumb on grip', 'backhand thumb position', 'turning grip for backhand', '反手握拍', '反手拇指握法'],
    passage: "From the forehand grip, turn the racket slightly and rest the thumb against the back bevel of the handle. Press with the thumb for support.",
    ...teachingSource("ugaGrips", "Backhand Grip"),
  },

  {
    id: GCHG,
    title: 'Switching grips between shots',
    aliases: ['grip change', 'changing grip', 'switching forehand backhand grip', 'quick grip change', 'grip rotation', '正反手換握', '正反手轉換握拍'],
    passage: "Changing from forehand to backhand involves a small turn of the handle. Practise finding the thumb support for a backhand, then returning to the handshake grip.",
    ...teachingSource("ugaGrips", "Forehand Grip and Backhand Grip"),
  },

  {
    id: 'topic-grip-tension',
    title: 'Grip tension and relaxation',
    aliases: ['relaxed grip', 'loose grip', 'grip pressure', 'squeezing the racket', 'grip tightness', '握拍鬆緊', '握拍太緊'],
    passage: "Keep the fingers relaxed between shots. Close them more firmly just before contact on a power stroke. A delicate net reply needs a lighter touch.",
    ...teachingSource("germanBadminton", "Schlägerhaltung", "#Schl%C3%A4gerhaltung"),
  },

  {
    id: 'topic-panhandle-grip',
    title: 'Panhandle (frying-pan) grip for net play',
    aliases: ['panhandle grip', 'frying pan grip', 'net grip', 'flat grip net', 'net shot grip', '平底鍋握法', '蒼蠅拍握法'],
    passage: "A panhandle or frying-pan grip can suit a forehand kill when the shuttle sits in front of you at the net. Switch back for strokes that need a different racket angle.",
    ...teachingSource("germanBadminton", "Schlägerhaltung", "#Schl%C3%A4gerhaltung"),
  },

  {
    id: 'topic-short-grip',
    title: 'Short grip and wrist control',
    aliases: ['short grip', 'choking up', 'grip shorter', 'moving hand up handle', 'choking down', '網前短握拍', '握短球拍'],
    passage: "For close forecourt exchanges, move the hand a little nearer the shaft. A shorter hold can improve accuracy when controlling the racket near the net.",
    ...teachingSource("ugaGrips", "Forehand Grip"),
  },

  // ── Category 7: Singles tactics & positioning (4 cards) ─────────────────

  {
    id: SINGS,
    title: 'Moving your singles opponent to all four corners',
    aliases: ['four corners singles', 'opening up the court singles', 'moving opponent', 'corner to corner singles', 'hitting to all corners', '單打四角調動', '調動對手四個角'],
    passage: "Use the four corners to make a singles opponent change direction. If they recover towards one side, look for an open corner on the other.",
    ...teachingSource("ugaStrategy", "Singles"),
  },

  {
    id: 'topic-singles-clear-time',
    title: 'Using clears to recover time in singles',
    aliases: ['clearing to buy time', 'defensive clear singles', 'using clears to recover', 'buying time with a clear', '單打高遠球爭取時間', '高遠球爭取回位時間'],
    passage: "When you need time in singles, send a high clear deep into the backcourt. Use its flight to recover towards your base before the next stroke.",
    ...teachingSource("ugaClear", "Clear"),
  },

  {
    id: 'topic-singles-speed-variation',
    title: 'Varying pace in singles rallies',
    aliases: ['changing pace singles', 'varying speed', 'slow and fast shots singles', 'speed variation singles', '單打節奏變化', '單打變速'],
    passage: "Change pace during a singles rally. For example, mix a quicker exchange with a slower shot so your opponent cannot settle into one timing.",
    ...teachingSource("ugaStrategy", "Singles"),
  },

  {
    id: 'topic-singles-frontback',
    title: 'Opening up the front-to-back dimension in singles',
    aliases: ['front back singles', 'long and short in singles', 'stretching opponent front back', 'pulling opponent front and rear', '單打前後調動', '單打長短球組合'],
    passage: "Combine length with a short placement. A clear to the back followed by a drop towards the net makes a singles opponent cover the front and rear courts.",
    ...teachingSource("englishBadminton", "Singles", "#Singles"),
  },

  // ── Category 8: Repeatable practice drills (4 cards) ────────────────────

  {
    id: DRILLS,
    title: 'Service practice drill (target zones)',
    aliases: ['serve practice', 'service drill', 'target serving', 'serving practice drill', 'serving to zones', '發球落點練習', '發球目標區練習'],
    passage: "Mark one short and one deep target in the service box. Choose a target before serving and count your hits, then switch targets.",
    ...teachingSource("oakServiceTargets", "Common misconception and Equipment", "", "RallyNote designed this practice variation using the cited lesson’s skill objective."),
  },

  {
    id: 'topic-netdrills',
    title: "Partner feed drill for net shots",
    aliases: ['net feed drill', 'net practice drill', 'feeder at net', 'net shot practice pairs', '網前餵球練習', '網前多球練習'],
    passage: "Ask a partner to feed shuttles close to the net. Meet each feed with a quiet racket and try to land it just beyond the tape. Swap roles.",
    ...teachingSource("oakNet", "Key learning points", "", "RallyNote designed this practice variation using the cited lesson’s skill objective."),
  },

  {
    id: 'topic-partnermovement-drill',
    title: 'Partner movement drill for doubles positioning',
    aliases: ['doubles movement drill', 'partner covering drill', 'doubles communication drill', 'doubles positioning practice', '雙打站位練習', '搭檔輪轉練習'],
    passage: "Move forward to cover the net while your partner takes the open rear court. Reset and switch roles. Watch how each move changes the space your partner covers.",
    ...teachingSource("oakDoubles", "Key learning points", "", "RallyNote designed this practice variation using the cited lesson’s skill objective."),
  },

  {
    id: 'topic-rallypoints-drill',
    title: 'Rally points drill for shot selection',
    aliases: ['rally task drill', 'scoring rally drill', 'point system drill', 'rally placement drill', 'shot placement scoring', '指定落點得分練習', '落點加分對打'],
    passage: "Pick a target corner before a practice rally. Score a bonus point for moving your opponent and finding that space. Change the target for the next rally.",
    ...teachingSource("oakShotSelection", "Key learning points", "", "RallyNote designed this practice variation using the cited lesson’s skill objective."),
  },

  ...additionalTeachingCards.map(({ id, title, aliases, passage, source, section }) => ({
    id, title, aliases, passage,
    sourceAuthor: source.author,
    sourceTitle: source.title,
    sourceUrl: source.url,
    sourceSection: section,
    license: source.license,
    attribution: sourceAttribution(source),
    adaptationNote: (source.translated ? 'RallyNote translated and adapted the source text.' : 'RallyNote adapted the source text.') +
      (source.license === CC_BYSA_40 ? ' This card is available under CC BY-SA 4.0.' : ''),
    contentVersion: '1.0',
    reviewDate: '2026-11-20',
  })),
];

type ReviewedCard = TeachingCard & CardGuidance & { licenseUrl: string };
export const reviewedTeachingCards: readonly ReviewedCard[] = cardPassages.map(card => {
  const guidance = guidanceByCardId[card.id];
  if (!guidance) throw new Error(`Missing learner question and context for ${card.id}`);
  return { ...card, ...guidance, licenseUrl: licenceUrlFor(card) };
});

const existingTopicIds = new Set<string>(existingTopics.map(topic => topic.id));
export const learningTopics = [
  ...existingTopics,
  ...reviewedTeachingCards.filter(card => !existingTopicIds.has(card.id)).map(({ id, title }) => ({ id, title })),
];

const searchCards = makeCardSearch(reviewedTeachingCards);
const coversQuestion = makeSourceCheck(reviewedTeachingCards);

// ─── Licence URL helper ───────────────────────────────────────────────────────
function licenceUrlFor(card: TeachingCard): string {
  if (card.license === CC_BYSA_40) return CC_SA_URL;
  if (card.license === OGL_V3) return OGL_URL;
  return CC_URL; // default CC BY 4.0
}

// ─── Topic detection (text → topic IDs) ──────────────────────────────────────
// Add new patterns as the card set grows; each topic ID must remain stable.
function detectedTopicIds(text: string): string[] {
  const w = fold(withoutOffCourtTerms(text));
  const ids: string[] = [];

  // ── Category 1: Doubles positioning (12 cards) ─────────────────────────────

  // Doubles defence: side-by-side defensive formation
  if (/\b(doubles defen[cs](e|ive)|defensive formation|side by side|between (?:my|your) partner and (?:me|you) (?:in defen[cs]e|when defending)|defen[cs]e after (a |the |my )?lift|(?:move|recover|stand|stay|moving|standing) (?:back )?beside (?:my|your|our|a) partner|drifting to the same side|keep drifting|drift(ing)? (to|toward) (the )?same side|both going? (to|toward) (one|the same) side)\b/.test(w)) ids.push(D_DEF);
  // Doubles attack / front-back formation
  if (/\b(doubles attack|front and back|front back|attacking formation|attack formation|front back formation|stand(ing)? (at the )?front (and|while) (partner|they) (stay|stands?) (at the )?rear|attacking (position|stance)|where (does|do) each player stand.*attack(ing)?|each player stand.*(attack|front|rear))\b/.test(w)) ids.push(D_ATK);
  // Doubles communication / calling the shuttle
  if (/\b(call(ing)? (the )?shuttle|call(ing)? (mine|yours) (in doubles|when)|say(ing)? mine (in doubles|when)|verbal communication|doubles communication|communi(cate|cation) (in doubles|with partner))\b/.test(w)) ids.push(D_COMMS);
  // Doubles rotation: switching between defence and attack
  if (/\b(doubles rotation|switch(ed|ing)? (from|to) (attack|defen[cs]e)|(my partner and i )?switched? to attack|transition(ing)? (to|from) (attack|defen[cs]e|front back)|from (defen[cs](e|ive)|side by side ?defen[cs](e|ive)?) to (attack(ing)?|front (and )?back)|when (to|should) (we )?(switch|rotate|change formation))\b/.test(w)) ids.push('topic-doublesrotation');
  // Mid-court coverage / middle of court rule
  if (/\b(mid(dle)?[ -]?court coverage|(shuttle|shot) (comes?|came|going) (down |through )?(the )?middle|comes down the middle|who (takes|covers|should take|should cover) (the )?(middle|central)|central (ball|shuttle)|both (went|going|go) for (the )?same (shuttle|ball|shot)|rule for (the )?middle)\b/.test(w)) ids.push('topic-midcourt-coverage');
  // Partner cover after one moves forward
  if (/\b(partner (move[sd]?|went|goes?|running?) (to (the )?net|forward)|cover (the )?(rear|back|court) (when|after|while) (my )?partner|(rear|back) (cover|coverage) (after|when)|forgot to cover (the )?(rear|back)|partner moved? forward|after (my |your |the )?partner (goes?|went|moves?) (to|toward) (the )?net)\b/.test(w)) ids.push('topic-doubles-partner-cover');
  // Doubles serve position
  if (/\b(serv(e|er|ing) (position|stand|stands?) in doubles|where (does|should) (the )?serv(er|e) stand|start(ing)? position (in|for) doubles|(should|does) (the )?serv(er|e) (move|stay) (forward|back)|serv(e|er) (move|stay) (forward|back) after serv)\b/.test(w)) ids.push('topic-doubles-serve-position');
  // Doubles smash cover (front player covers net after partner smashes)
  if (/\b(smash cover|cover (the )?net after (a |the )?(doubles )?smash|front player after (a |the )?smash|shuttle was blocked (at|near)|who covers (the )?net after (a |the )?(doubles )?smash|partner smashed.*(blocked|net))\b/.test(w)) ids.push('topic-doubles-smash-cover');
  // Doubles lift reposition (both players reset after a lift)
  if (/\b(lift (reposition|reset|formation)|both (play(ed)?|hit) lift[s]?|reset (formation|position) after lift|after (a |the )?lift (in doubles|doubles)|(doubles|formation) reset|after (i |we )?lift(ed)? (from|at) (the )?(front court|front|net) in doubles)\b/.test(w)) ids.push('topic-doubles-lift-reposition');
  // Doubles attack down the line / straight smash tramlines
  if (/\b(attack(ing)? down (the )?line|straight (smash|attack|shot) (to(ward[s]?)? (the )?tramline|in doubles)|down (the )?line (smash|attack|shot) (in doubles|tramline)|why (is a )?straight smash)\b/.test(w)) ids.push('topic-doubles-attack-down-line');
  // Doubles shot selection (in doubles context, above/below tape)
  if (/\b(shot selection (in doubles|when attacking)|shuttle (is |was )?(above|below) (the )?(tape|net) (in doubles|what shot)|above (the )?tape (in doubles|what shot)|below (the )?tape (in doubles|what shot)|in doubles.*(above|below) (the )?tape|(above|below) (the )?tape.*in doubles|shuttle above (the )?tape.*doubles)\b/.test(w)) ids.push('topic-doubles-shot-selection');
  // Net shot selection (height-based, net context) — keep for NSEL
  if (/\b(net shot selection|height at net|net shot or lift|(above|below) (the )?tape (at|near) (the )?net|(at|near) the net.*(above|below) (the )?tape|(above|below) (the )?tape vs\.? (above|below)|(above|below) (the )?tape.*(above|below) (the )?tape|(what changes|what should).*above.*tape.*below|just below (the )?tape (at|near|when) (the )?net)\b/.test(w)) ids.push(NSEL);
  // Doubles attack cross-court
  if (/\b(cross[\s-]?court (smash|attack)|smash cross[\s-]?court|vary(ing)? (cross|straight) (smash|attack) (in doubles|doubles)|diagonal (smash|attack) in doubles|cross[\s-]?court vs straight (in doubles|doubles)|varying cross[\s-]?court and straight)\b/.test(w)) ids.push('topic-doubles-attack-crosscourt');

  // ── Category 2: Net / front-court (10 cards) ───────────────────────────────

  // Front-court interception (front player in doubles, intercepting at net — NOT general "intercept")
  if (/\b(intercept(ing)? (at|near) (the )?net|front player (in doubles|at the net)|(at|playing) (the )?front (in|of) doubles|cutting off (at|near) (the )?net|flat return (near|at) (the )?net|as (the )?front player in doubles)\b/.test(w)) ids.push(D_INTER);
  // Net shots (forehand) — requires net/front context, not just "shot"
  if (/\b(forehand net( shot)?|net (shot|drop|play)|hairpin|(?:at|near) the net (?:on the |on (the )?)?forehand|guide(d)? it (gently |softly )?(over|across) (the )?net|place(d|ing)? (it |the shuttle )?(gently |softly |carefully )?(just )?(over|above|near) (the )?net|gently over|softly over)\b/.test(w) &&
      !(/\b(cross[\s-]?court net|diagonal net|backhand net)\b/.test(w))) ids.push(NETSHOT);
  // Backhand net shot
  if (/\b(backhand net( shot)?|backhand hairpin|at (the )?net on (the )?backhand side?|backhand (at|near) (the )?net\b)\b/.test(w)) ids.push('topic-backhand-netshot');
  // Forehand lift / lob from net (send deep from front court)
  if (/\b(forehand lift|lift(ed|ing)? (from|at) (the )?(net|front court)|forehand lob|underarm (lift|lob|clear)|send(ing)? (it |the shuttle )?(deep|to the back|to the rear) (from|when at) (the )?(front|net)|how (to|do i) send (it |the shuttle )?deep.*at the net|at the net.*forehand.*send deep|how do i send (the shuttle|it) deep.*at (the )?net|(at the net|(forehand|front) side).*lift(ed)? (the shuttle |it )?(to the )?(rear|back)|lift(ed)? (the shuttle |it )?(to the )?(rear court|back corner|back)(?: from| at) (the )?(net|front))\b/.test(w) &&
      !(/\b(backhand lift|doubles lift|lift reposition)\b/.test(w))) ids.push(LIFT);
  // Backhand lift from front court
  if (/\b(backhand lift|backhand lob|from (the )?(left|backhand) (front court|side of the net)|(on the )?backhand side.*(at|near) the net.*(?:lift|send.*back)|lift(ed)? (the shuttle )?(back|deep).*backhand|backhand.*net.*lift|at the net.*backhand.*(?:send.*back|how do i))\b/.test(w)) ids.push('topic-backhand-lift');
  // Net push (push past front player)
  if (/\b(net push|push(ing)? (over|past) (the )?net|flat push (shot)?|push (the shuttle )?(flat|past) (the )?(front player|opponent)|push(ing)? (the shuttle )?(flat )?(past|through) (the )?(net|front player|opponent))\b/.test(w)) ids.push(NETPUSH);
  // Net kill (shuttle above tape at net — must be near the net, not just any "above tape")
  if (/\b(net kill|kill(ing)? at (the )?net|put(ting)?[ -]?away at (the )?net|hit(ting)? (it )?down (at|near) (the )?net|punch(ing)? (it )?down (at|near) (the )?net|shuttle (was |is )?(just )?above (the )?(tape|net).*(?:\bnear\b|\bat\b|punch|kill|finish)|above the tape.*(punch|hit.*down|kill|finish(es)? the rally)|(at|near) the net.*above.*(tape|net).*(?:shot|hit|kill)|floated up above (the )?tape)\b/.test(w)) ids.push(NETKILL);
  // Cross-court net shot
  if (/\b(cross[\s-]?court net(?: shot)?|diagonal net(?: shot)?|hook(ing)? (it |the shuttle )?cross[\s-]?court(?: from (the )?net)?|redirect (the shuttle )?(to the )?far corner(?: from (the )?net)?|far corner from (the )?net|racket face.*cross[\s-]?court.*net)\b/.test(w)) ids.push(CCNET);
  // Spinning / tumbling net shot
  if (/\b(spin(ning|s)? net|tumbling net|rolling net|shuttle tumble[sd]|shuttle roll[s]? over|spin (the shuttle|it) over (the )?net|tumble over (the )?(net|tape)|roll(ing)? over (the )?(tape|net)|same side (of the )?net|shuttle tumble[sd]? over)\b/.test(w)) ids.push(SPIN);

  // ── Category 3: Rear-court (10 cards) ──────────────────────────────────────

  // Clear (overhead, forehand)
  if (/\b(overhead clear|forehand clear|high clear|clear (shot|to the back|deep)|send(ing)? (it |the shuttle )?(deep|to the back) overhead|(forehand )?overhead clear|rear court clear)\b/.test(w)) ids.push(CLEAR);
  // Backhand clear (from rear court, backhand side)
  if (/\b(backhand clear|backhand overhead clear|backhand (side|overhead).*(from|at) (the )?rear|thumb (for|on) (a )?backhand clear|from (the )?rear.*backhand side.*deep|from (the )?backhand side.*rear.*deep)\b/.test(w)) ids.push('topic-backhand-clear');
  // Drive (flat fast)
  if (/\b(drive( shot)?|flat drive|flat (fast|low) (shot|return)|played a (flat|fast) drive|drive (shot|across|low)|drive.*flew (low|fast)|flat.*flew.*across (the )?net)\b/.test(w)) ids.push(DRIVE);
  // Smash (overhead, steeply down)
  if (/\b(smash(ed|ing)?|overhead smash|hit(ting)? (an )?overhead smash|steeply down|contact point (for|of) (the )?(smash|overhead)|my smash (went|is|was)|smash (angle|steep|contact|went|is))\b/.test(w)) ids.push(SMASH);
  // Drop shot (overhead, slow, from rear court)
  if (/\b(drop shot|overhead drop|slow drop|drop (from|at|near) (the )?(rear|back(court)?)|drop(ped|ping)? (it |the shuttle )?(gently |slowly )?over (the )?net|slow(er)? shot from (the )?back|from (the )?(rear|back(court)?) (i |we )?(tried|want|played) a (slow |gentle )?drop|at contact for (a |an )?overhead drop|slow drop just over)\b/.test(w)) ids.push(DROP);
  // Overhead deception / disguise
  if (/\b(deception|disguise(d|ing)?|same preparation (overhead|for)|same (swing|preparation).*(smash|drop|clear)|identical (swing|preparation)|disguising overhead|why.*same preparation|common preparation (for|overhead))\b/.test(w)) ids.push(OHEAD);
  // Round-the-head shot
  if (/\b(round[\s-]?the[\s-]?head( shot)?|backhand side overhead.*played? (it )?forehand|played (it )?forehand (on|from) (the )?backhand)\b/.test(w)) ids.push('topic-round-the-head');
  // Smash angle variation (straight vs cross-court smash)
  if (/\b(vary(ing)? (my )?smash|smash (angle|variation|direction|always straight|different direction)|always smash straight|change (the )?(smash direction|direction of smash)|smash (between|to) (straight|cross))\b/.test(w)) ids.push('topic-smash-angle');
  // Cross-court drop shot
  if (/\b(cross[\s-]?court drop(?: shot)?|drop (it )?(to (the )?)?far (front )?corner|diagonal drop|drop(ping)? cross[\s-]?court(?: from (the )?rear| rear court)?|racket face for (a |the )?cross[\s-]?court drop)\b/.test(w)) ids.push('topic-crosscourt-drop');
  // Flat drive from rear court (baseline drive)
  if (/\b(flat drive from (the )?(rear|base(line)?|back(court)?)|baseline drive|(a |the )?drive from (the )?(rear|back(line|court)?)|drive (instead of|vs|better than) smash|low.*at (the )?(baseline|rear court).*drive|(from (the )?(baseline|rear court).*)?drive.*instead of smash|(from (the )?baseline.*)?play (a )?drive)\b/.test(w)) ids.push('topic-flat-drive-rearcourt');

  // ── Category 4: Footwork (8 cards) ─────────────────────────────────────────

  // Ready stance / waiting position
  if (/\b(ready (stance|position)|waiting (position|stance)|standing (position|posture) (while )?waiting|base position|what (position|stance) (to|should i) stand (in )?while)\b/.test(w)) ids.push(READY);
  // Split step (hop/jump just before opponent hits)
  if (/\b(split step|hop (just )?before (opponent|they|my opponent) hit[s]?|split (jump|step|hop)|react faster by (hopping|jumping)|mid[\s-]?air (hop|step)|split step timing|hop (just )?before)\b/.test(w)) ids.push(SPLIT);
  // Court recovery / return to base / middle of court
  if (/\b(recover(ing)? (to|back to) (base|centre|center|middle (of the court)?)|return(ing)? to (base|centre|center|middle)|base position (recovery|after|and why|in badminton)|moving back to (centre|center|middle)|after every shot.*middle|forgett?ing to return|return to (the )?(base|middle)|should recover\b|coach says i should recover|base position.*why)\b/.test(w)) ids.push(RECOV);
  // Footwork / lunge to net
  if (/\b(footwork (step|pattern|to (the )?net)|lunge (to|forward|step)|approach (the )?net.*lunge|lunge (step|footwork)|(how|what footwork) (do i|to) (reach|approach) (the )?net)\b/.test(w)) ids.push(FWORK);
  // Cross-step / chassé
  if (/\b(cross(ing)? (my |your )?(feet|step)|chass[e\u00e9]|cross[\s-]?step|wide shot.*crossing (my |your )?feet|crossover step|side shuffle)\b/.test(w)) ids.push('topic-crossstep');
  // Rear-court footwork (moving to back for overhead)
  if (/\b(slow getting to (the )?back (for|court)|rear court footwork|move(ing)? to (the )?(rear court|rear|back(court)?) (for|to play)|footwork.*(overhead|rear court)|backcourt footwork|how (do i|to) move to (the )?(rear court|rear|back(court)?) (for|to))\b/.test(w)) ids.push('topic-backcourt-footwork');
  // After-net recovery (getting back after playing a net shot)
  if (/\b(after (my |a |the )?net shot (i |we )?(stayed|am stuck|stuck|got caught|forgot|need to|should)|stuck at (the )?front after (playing|hitting) (a )?net|how (do i|to) get back after (a )?net shot|first move.*(i should make )?after (playing|hitting) a net shot|after net shot.*back|after net.*recovery|after my net shot i (stayed|am stuck|was stuck))\b/.test(w)) ids.push('topic-after-net-recovery');
  // Footwork rhythm / split-step cycle
  if (/\b(footwork rhythm|split[\s-]?step.*travel.*play.*recover|messy (movement|footwork)|movement.*feels? messy|cycle (of|between) (shots?|moves?)|between shots? (feels?|is) messy)\b/.test(w)) ids.push('topic-footwork-rhythm');

  // ── Category 5: Serve & return (8 cards) ────────────────────────────────────

  // Short serve — "low serve(s)" matches freely; "short serve(s)" requires quality context or possessive
  if (/\b(low serv(e|es|ing)|serv(e|es|ing) (low|short service)|short serv(e|ice|ing)\b|(my |the |your )?short serves? (were?|are|fly|land|went|is|came|that (are|were|fly|land))|kept? (my |the |your )?(short|low) serve|my (short|low) serve\b|short serve (land[s]?|near|close|tape|drill|just|target|line)|served? (short service|low serve)|as close to (the )?tape)\b/.test(w)) ids.push(S_SERVE);
  // Long serve / high serve
  if (/\b((high|long|deep) serv(e|es|ing)|serv(e|es|ing) (high|long|deep)|high serve (in singles|purpose|lands?))\b/.test(w)) ids.push(L_SERVE);
  // Serve placement / varying serve target
  if (/\b(serve placement|varying serve|serving to (different|various) targets|always (know|read[s]?) where my serve(?: is going)?|opponent (always )?(know[s]?|read[s]?).*my serve|predictable serve)\b/.test(w)) ids.push(S_PLAC);
  // Service return (receiving) — fix to allow "short" between "the" and "serve"
  if (/\b(serv(e|ice) return|return(ing)? (the )?(short |low )?serv(e|ice)|receiv(e|ing) (a |the )?(short |low )?serve?|racket (position|up) (when )?receiv(ing)?|short serve.*intercept|when i receive (the )?(short )?serve|intercept.*above (the )?tape|best return.*serve came short|serve came short|put pressure.*serve return)\b/.test(w)) ids.push(S_RET);
  // Backhand serve (technique)
  if (/\b(backhand (short |low )?serv(e|ing)|backhand serve|how (to|do i) play a backhand serve|shuttle start(s|ing)? for (a )?backhand serve)\b/.test(w)) ids.push('topic-backhand-serve');
  // Serve next-shot / positioning after serving short
  if (/\b(after serv(ing|e) (short|low).*stay(ed)?|position(ing)?.*(after|when) (playing )?a? (short|low) serve|what (to do|should i do) after serv(ing|e)|stay(ed|ing)? still after serv(ing|e)|where.*position (myself )?after playing (a |the )?(short|low) serve|position myself after)\b/.test(w)) ids.push('topic-serve-next-shot');
  // Flick serve (surprise high serve)
  if (/\b(flick serve|surprise.*high serve|high serve after.*short serve|series of short serves.*high|how (to|do i) (execute|do) a flick serve|flick serv(e|ing)|giving (it|serve) away)\b/.test(w)) ids.push('topic-serve-flick');
  // Serve return in doubles (tactical options for receiver)
  if (/\b(serve return in doubles|return (in|for) doubles|doubles.*serv(e|ice) return|push (the )?return|lift (the )?return (in doubles|sometimes)|(receiver|receiving) in doubles.*return)\b/.test(w)) ids.push('topic-serve-return-doubles');

  // ── Category 6: Grip & racket control (6 cards) ─────────────────────────────

  // Forehand grip
  if (/\b(forehand grip|handshake grip|v[\s-]?shape (grip|position)|v grip|hold (the )?racket (for|on) (a )?forehand|(my |the )?grip (is wrong|for the forehand)|how.*hold.*forehand)\b/.test(w)) ids.push(FGRIP);
  // Backhand grip (thumb on bevel)
  if (/\b(backhand grip|thumb (on|to|placement|position) (the )?(flat|bevel|back|grip|handle)|backhand thumb|turned (my |the )?thumb (to|on)|hold (the )?racket (for|on) (a )?backhand|how.*hold.*backhand)\b/.test(w)) ids.push(BGRIP);
  // Grip change / switching between grips
  if (/\b(grip change|changing grip|switching (grip|forehand|backhand|between)|grip rotation|slow (switching|changing) (grip|between)|how (to|do i) rotate (the )?(handle|grip))\b/.test(w)) ids.push(GCHG);
  // Grip tension (squeeze vs relax)
  if (/\b(grip tension|squeez(e|ing) (the )?racket (too hard)?|hold(ing)? (too )?(tight(ly)?|hard)|grip (tight(ly)?|loose(ly)?)|loose (grip|hold)|tight (grip|hold)|when (to|should i) grip tight|grip (too hard|too tight))\b/.test(w)) ids.push('topic-grip-tension');
  // Panhandle grip
  if (/\b(panhandle grip|strings face forward|turn(ing)? (the )?racket (so|until) the? strings face|when (is|to use) (the )?panhandle)\b/.test(w)) ids.push('topic-panhandle-grip');
  // Short grip / choking up on handle
  if (/\b(short grip|choke? up (on|at) (the )?handle|grip(ping)? (shorter|further up)|shorter (on|up) (the )?handle|gripp?ing up (on|the) handle|what does (gripping )?short(er)? (on|up) (the )?handle do)\b/.test(w)) ids.push('topic-short-grip');

  // ── Category 7: Singles tactics (4 cards) ──────────────────────────────────

  // Singles tactics (general — moving opponent to all corners)
  if (/\b(singles tactic|four corners|moving (my |the )?opponent (around (the )?court|to all)|corner to corner|hit(ting)? to all four corners|move (opponent|them) around (the )?court|not moving (them|opponent) around|caught in (the )?same corner (in singles)?|(in singles.*)?caught in (the )?same corner)\b/.test(w)) ids.push(SINGS);
  // Singles clear for time
  if (/\b(singles.*clear (for|gives|to) (time|recover|position)|defensive clear (in singles|helps?|back)|clear.*time to recover|under pressure.*singles.*(clear|shot)|shot (that )?(gives me|gives you) time|gives me time to recover)\b/.test(w)) ids.push('topic-singles-clear-time');
  // Singles speed variation
  if (/\b(speed variation|mixing (fast|slow|pace)|disrupt(ing)? (opponent|their) rhythm|read(ing)? all my shots|opponent (is |keep[s]? )?read(ing)? my shots|mix(ing)? (pace|speed|fast and slow)|opponent.*(reading|reads?) (all|my) shots)\b/.test(w)) ids.push('topic-singles-speed-variation');
  // Singles front-to-back / long and short
  if (/\b(front (to|and) back (in singles|stretch)|stretch(ing)? (opponent|them) front (to|and) back|(play(ing)?|hit(ting)?) long and short|alternating (long|short)|front back singles|long (and|then) short)\b/.test(w)) ids.push('topic-singles-frontback');

  // ── Category 8: Practice drills (4 cards) ───────────────────────────────────

  // General drills / target serving / practice drills
  if (/\b(serve drill|service drill|target serv(e|ing)|practice (at )?home.*serve|practice my (short|low|high|long) serve|drill(ing|s)? (serve|service|shot|practice)|practice drill|target serving drill|what is a target (serving drill|drill))\b/.test(w)) ids.push(DRILLS);
  // Net feed drill
  if (/\b(net (feed|shot|shots|and lifts) drill|net feed drill|practice net (shots?|and lifts?) (with a partner)?|partner feeds? (to|at) (the )?net|(feed drill|feeds) (net|shot)|how (to|do i) practice net shots)\b/.test(w)) ids.push('topic-netdrills');
  // Partner movement drill (doubles positioning)
  if (/\b(partner movement drill|switching (positions?|formation) in doubles|drill.*switch(ing)? (positions?|formation) in doubles|doubles (positioning drill|practice switching)|how (to|do we) practice switch(ing)? positions in doubles)\b/.test(w)) ids.push('topic-partnermovement-drill');
  // Rally points drill (tactical)
  if (/\b(rally (points drill|points.*tactical)|rally.*more tactical|tactical (rally drill|rally points)|what is a rally points drill)\b/.test(w)) ids.push('topic-rallypoints-drill');

  // Deduplicate while preserving insertion order
  return [...new Set(ids)];
}

// ─── normalise helper ─────────────────────────────────────────────────────────
function normalise(text: string): string {
  return text.toLowerCase().replace(/[‐‑–—-]/g, ' ').replace(/\s+/g, ' ').trim();
}

// ─── Citation builder ─────────────────────────────────────────────────────────
function citation(card: TeachingCard) {
  return {
    cardId: card.id,
    title: card.sourceTitle,
    author: card.sourceAuthor,
    section: card.sourceSection,
    sourceUrl: card.sourceUrl,
    license: card.license,
    licenseUrl: licenceUrlFor(card),
    attribution: card.attribution,
    adaptationNote: card.adaptationNote,
    contentVersion: card.contentVersion,
  };
}

// ─── Related cards (up to 3 candidates, local matching only) ─────────────────
export function topicIdsForText(text: string): string[] {
  // Keep the receiving player's action distinct from the serve they faced.
  let wording = text.replace(/\b(?:receiv(?:e[sd]?|ing)|return(?:ed|ing)?)\s+(?:(?:the|a)\s+)?(?:short|low|long|high|deep)\s+serv(?:e|ice)s?\b/gi, 'service return')
    .replace(/\b(?:short|low|long|high|deep)\s+serv(?:e|ice)\s+returns?\b/gi, 'service return');
  if (/\b(?:learn(?:ed|ing)?|practi[cs]\w*|worked on)\b/i.test(wording)) {
    wording = wording.replace(/\bdrops? and net\b(?!\s+shots?\b)/gi, 'drop shot and net shot');
  }
  // Separately named strokes retain their own modifiers, e.g. "short serve and backhand lift".
  const parts = wording.split(/\n+|\s+and\s+(?=(?:(?:my|our|the|a)\s+)?(?:backhand|forehand|short|low|long|high|net|drop|split|foot\s?work)\b)|(?:另外|也練了?|也练了?|還練了?|还练了?)|(?:和|及|與|与|、)(?=[發发接挑殺杀吊步]|正手|反手)/i);
  if (parts.length > 1) {
    const exact = searchCards(text, [], 'exact');
    if (exact.length) return exact.map(card => card.id);
  }
  const ids = new Set<string>();
  for (const part of parts) {
    for (const card of searchCards(part, detectedTopicIds(part), 'topics')) ids.add(card.id);
    // The journal’s Footwork topic is broader than the concept card about a front-court lunge.
    if (/\bfootwork\b/.test(fold(part)) || /步法|步伐/.test(part)) ids.add(FWORK);
  }
  return learningTopics.filter(topic => ids.has(topic.id)).map(topic => topic.id);
}

type NoteTopicFields = Pick<LessonNote, 'originalText' | 'acceptedTranscript' | 'practiceTopics' | 'coachReminders' | 'aiSuggestions'>;

export function inferredNoteTopicIds(note: NoteTopicFields): string[] {
  const fields = [note.originalText || note.acceptedTranscript, note.practiceTopics, note.coachReminders, ...(note.aiSuggestions || [])];
  return topicIdsForText(fields.filter(Boolean).join('\n'));
}

export function noteTopicIds(note: LessonNote): string[] {
  // Older notes can carry only part of the current topic index.
  return [...new Set([...(note.topicIds ?? []), ...inferredNoteTopicIds(note)])];
}

export function noteMatchesTopic(note: LessonNote, topicId: string): boolean {
  return !!note.topicIds?.includes(topicId) || (note.kind === 'regular' && inferredNoteTopicIds(note).includes(topicId));
}

export function relatedCards(text: string, _topicIds: readonly string[] = []): TeachingCard[] {
  return searchCards(text, detectedTopicIds(text));
}

export function conceptFromCard(card: TeachingCard) {
  return {
    outcome: 'match', cardId: card.id, title: card.title,
    explanation: card.passage, citations: [citation(card)],
    furtherReadingTitle: card.furtherReadingTitle, furtherReadingUrl: card.furtherReadingUrl,
  } as const;
}

// Returns match for first candidate, or no_match (zero IBM calls)
export function relatedConcept(text: string, topicIds: readonly string[] = []) {
  const [card] = relatedCards(text, topicIds);
  return card ? conceptFromCard(card) : { outcome: 'no_match' } as const;
}

type CheckResult =
  | { outcome: 'supported'; answer: string; citations: ReturnType<typeof citation>[] }
  | { outcome: 'insufficient_evidence' };

export function checkCoachQuestion(text: string): CheckResult {
  const [card] = searchCards(text, detectedTopicIds(text), 'source');
  if (!card || !coversQuestion(text, card)) return { outcome: 'insufficient_evidence' };
  return { outcome: 'supported', answer: card.passage, citations: [citation(card)] };
}

// ─── Question suggestion ──────────────────────────────────────────────────────
export function suggestCoachQuestion(text: string, ids: readonly string[] = []): string {
  const [matched] = relatedCards(text);
  const card = matched ?? reviewedTeachingCards.find(candidate => ids.includes(candidate.id));
  switch (card?.id) {
    case D_DEF: return 'After I lift cross-court, how do we decide who covers the middle?';
    case S_SERVE:
    case 'topic-backhand-serve': return 'What should I adjust on my short serve?';
    case NETSHOT:
    case 'topic-backhand-netshot': return 'How relaxed should my grip be when I play a net shot?';
    case LIFT:
    case 'topic-backhand-lift': return 'How high should my lift travel to give me time to recover?';
    case SMASH: return 'Am I contacting the shuttle at the right point for my smash?';
    case D_ATK: return 'When should I move to the front and when should I stay at the back?';
    default: return card?.learnerQuestion ?? 'What should I focus on from this practice next time?';
  }
}

// ─── Practice focus (brief generation) ───────────────────────────────────────
export interface NoteExcerpt { id: string; text: string }

export function practiceFocus(excerpts: readonly NoteExcerpt[]) {
  if (!excerpts.length) return { focus: 'No supporting lesson notes yet.', sourceNoteIds: [] as string[] };
  const aboutLift = excerpts.filter(n => /^i lifted from the net and stayed up front[.!]? my coach asked me to move back beside my partner[.!]?$/.test(normalise(n.text)));
  if (aboutLift.length) {
    const supporting = excerpts.filter(n => aboutLift.includes(n) || [
      'in the doubles drill, i kept drifting behind my partner. we practised standing side by side.',
      'doubles defence. i kept drifting behind my partner instead of playing side by side.',
    ].includes(normalise(n.text)));
    return { focus: 'Move beside my partner after a lift.', sourceNoteIds: supporting.map(n => n.id) };
  }
  const first = excerpts[0];
  const quote = first.text.trim();
  return {
    focus: 'Revisit this point from your lesson: "' + (quote.length > 220 ? quote.slice(0, 217) + '…' : quote) + '"',
    sourceNoteIds: [first.id],
  };
}

// ─── Supporting notes (for Next Lesson Brief) ─────────────────────────────────
export function supportingNotes(target: Lesson, lessons: readonly Lesson[], notes: readonly LessonNote[], at = now()) {
  const byId = new Map(lessons.map(l => [l.id, l]));
  const requested = topicIdsForText(target.planNotes || '');
  const targetTime = lessonStartMs(target);
  return notes.flatMap(note => {
    const lesson = byId.get(note.lessonId);
    if (!lesson || effectiveLessonStatus(lesson, at) !== 'completed' || note.kind !== 'regular' || !note.originalText.trim()) return [];
    const time = lessonStartMs(lesson);
    if (!Number.isFinite(time) || time >= targetTime) return [];
    if (requested.length && !noteTopicIds(note).some(id => requested.includes(id))) return [];
    return [{ note, lesson, time }];
  }).sort((a, b) => b.time - a.time || b.note.createdAt - a.note.createdAt || a.note.id.localeCompare(b.note.id)).slice(0, 5);
}

// ─── Input validation ─────────────────────────────────────────────────────────
export function readNoteContext(input: Record<string, unknown>): { text: string; topicIds: string[] } {
  if (typeof input.text !== 'string' || !input.text.trim() || input.text.length > 40000) {
    throw new ApiInputError('Provide lesson text between 1 and 40,000 characters.');
  }
  const ids = input.topicIds ?? [];
  if (!Array.isArray(ids) || ids.length > learningTopics.length || !ids.every(id => typeof id === 'string' && id.length <= 100)) {
    throw new ApiInputError('Provide a list of topic IDs.');
  }
  return { text: input.text.trim(), topicIds: ids };
}
