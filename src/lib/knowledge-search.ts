import type { TeachingCard } from './types';
import { chineseSearchQuestions } from './teaching-cards/search-queries';

const han = /\p{Script=Han}/u;

// Learners often write the name of the stroke in English inside a Chinese note.
const bilingualTerms: Array<[RegExp, string]> = [
  [/\bgrip rotation\b/g, '正反手換握'],
  [/(?:前臂|手臂|肩膀|身體|手腕)\s*rotation\b/g, '旋轉'],
  [/\b(?:forearm|shoulder|hip|body|wrist) rotation\b/g, '旋轉'],
  [/\b(?:short|low) serve\b/g, '發短球'], [/\b(?:high|long) serve\b/g, '發高遠球'],
  [/\bflick serve\b/g, '偷發後場'], [/\bgrips?\b/g, '握拍'],
  [/\b(?:doubles )?rotation\b/g, '輪轉'], [/\bdoubles\b/g, '雙打'], [/\bsingles\b/g, '單打'],
  [/\bfootwork\b/g, '步法'], [/\bsplit[ -]step\b/g, '分腿墊步'], [/\bnet shots?\b/g, '放網'],
  [/\bdrop shots?\b/g, '吊球'], [/\bbackhand\b/g, '反手'], [/\bforehand\b/g, '正手'],
  [/\bsmash(?:es)?\b/g, '殺球'], [/\bdrives?\b/g, '平抽球'], [/\bclears?\b/g, '高遠球'],
  [/\blifts?\b/g, '挑球'], [/\bpartner\b/g, '搭檔'],
];
function chineseText(text: string): string {
  let normalized = text.normalize('NFKC').toLowerCase();
  for (const [term, translation] of bilingualTerms) normalized = normalized.replace(term, translation);
  return normalized.replace(/隊友/g, '搭檔').replace(/怎樣|如何/g, '怎麼').replace(/換站位/g, '換位').replace(/臺/g, '台');
}
const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh-Hant', { granularity: 'word' }) : undefined;
const chineseFillers = new Set('我 我們 你 你們 他 他們 自己 的 得 地 了 著 是 在 於 也 又 有 和 跟 與 並 就 去 到 那 這 這時 時 時候 一個 一下 今天 剛剛 有點 教練 說 想 想要 知道 請 請問 問 該 應該 可以 能 要 需要 怎麼 什麼 哪裡 哪個 哪一個 何時 什麼時候 為什麼 嗎 呢 會 能不能 是不是 來 把 球 時機'.split(' '));
function chineseTerms(text: string): string[] {
  if (!segmenter) return []; // Exact aliases and reviewed questions still work on older browsers.
  return Array.from(segmenter.segment(text), s => s.segment)
    .filter(term => han.test(term) && !chineseFillers.has(term));
}

export function fold(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/['’]s\b/g, '').replace(/[-‐‑–—]/g, ' ').replace(/\s+/g, ' ').trim();
}

// Canonical English vocabulary is shared by retrieval and the evidence guard.
// Phrases that distinguish a player's location from the shuttle's destination
// are handled before individual words are compared.
const equivalents = [
  'back rear backcourt baseline backline rearward',
  'front forecourt frontcourt forwards forward',
  'centre central center middle midcourt',
  'doubles partners partnership pairs pair partner teammate teammates',
  'defence defense defensive defensively defend defending defended',
  'attack attacking attacks attacked offensive offence offense',
  'position positions stand stands standing formation lineup formations positioning positioned',
  'racket racquet racquets rackets', 'shuttle shuttlecock shuttles shuttlecocks birdie',
  'net tape netting', 'hold held holding grasp grasping',
  'grip gripping gripped grips', 'switch switching transition switchovers switched switches rotate rotating rotation change changed changing',
  'hit hits hitting strike striking struck strokes stroke playing played plays play',
  'return returning returned returns reply replies', 'serve serving serves served service',
  'receive receiving receiver receivers receives', 'travel travels travelled trajectory flight fly flies flew',
  'land landed lands landing', 'reach reaching reached', 'hand hands', 'handle handles', 
  'move moves moving moved movement', 'opponent opponents opposition',
  'side lateral sideways', 'straight line', 'corner corners', 'cover covers covering covered coverage',
  'pressure pressed pressured', 'ready waiting stance prepare preparing prepared preparation',
  'practice practicing practise practised practises practiced practising practiced',
  'drill drills exercise exercises training', 'call calls calling verbal communicate communication',
  'shout say saying', 'overhead overarm', 'lift lifting lifted lifts lob lobs',
  'underarm underhand', 'crosscourt diagonal diagonally', 'recover recovery recovering recovered reset',
  'high higher', 'low lower', 'deep deeper depth far long length', 'quick quickly quicker rapid rapidly fast faster speed',
  'slow slower slowing slowly', 'purpose function useful achieve achieves advantage help helps helpful',
  'flat horizontally horizontal', 'gentle gently soft softly', 'aim aims target targets aiming targeted targeting', 
  'opportunity opportunity opening openings space', 'spin spinning tumble tumbles tumbling roll rolls rolling', 
  'relax relaxed relaxation loose loosely', 'tight tightly tightness tension squeeze squeezing firmly',
  'float floated floats floating', 'smash smashed smashes smashing', 'strength strong power powerful',
  'step steps stepping', 'control controlled controlling', 'push pushed pushes pushing', 'bounce bouncing',
  'height heights', 'direction directions angle angles angled', 'vary variation varying varies different alternate alternating alternately',
  'rhythm rhythmic pace', 'contact contacting contacted impact', 'tighten tightening', 
  'block blocked blocking blocks', 'type kind', 'form shape forms', 'play shot shots', 'handed side handedness',
  'drop drops dropping', 'touch touching touched', 'lunge lunges lunging', 'earn earns earned',
  'win wins winning won', 'keep keeps keeping kept', 'point points pointing', 'swing swings swinging',
  'mime mimes mimed', 'opponent rival rivals', 'finish finishes finished finishing',
  'force forces forced forcing', 'see sees saw seeing observe watching watch',
  'review reviews reviewed reviewing',
];
const canon = new Map<string,string>();
for (const group of equivalents) {
  const [key,...words] = group.split(' ');
  const stem = canon.get(key) || key;
  for (const word of [key,...words]) if (!canon.has(word)) canon.set(word, stem);
}
const common = new Set(('a an the this that these those it its i me my mine we us our ours you your yours he she they their them themselves myself yourself ourselves both each one other same another should shall can could would will may do does did doing is am are was were be being been have had has get gets got getting give gives use uses used using do how what why where who when which there then than so if of for to as on by with from at in into through and or while when before after during around out up down off over from instead for against just as an still even always most more much many enough should usually generally generally typically normally usual typical recommended recommend recommendation source badminton game games players player practice today yesterday coach coaching told taught said want wants need needs need know looks look like seem trying tried try what would good best better that some get make makes made take takes taking go goes going do could situation often every suppose supposing example').split(' '));

function tokens(text: string): string[] {
  const words = fold(text).replace(/\bcross court\b/g, 'crosscourt').replace(/\b(?:rear|back) court\b/g, 'back')
    .replace(/\bfront court\b/g, 'front').replace(/\bmid court\b/g, 'midcourt').match(/[a-z]+/g) || [];
  return words.filter(w=>!common.has(w)).map(w=>canon.get(w) || w);
}

// Strong context signals complement the aliases on the card. In particular
// the last corner named in a note can be the destination rather than the origin.
function intentTopics(text: string): string[] {
  const w = fold(text);
  const has = (re: RegExp) => re.test(w);
  const ids: string[] = [];
  const add = (id: string) => ids.push('topic-' + id);
  const net = has(/\b(net|tape|front ?court|forecourt)\b/);
  const deep = has(/\b(deep|back|rear|baseline)\b/);
  const backhand = has(/\bbackhand\b/);
  const lift = has(/\b(lift\w*|lob\w*|underarm|underhand)\b/);
  const frontOrigin = has(/\b(?:from|at|near|in|on)\s+(?:(?:my|the|our|forehand|backhand|right|left|low)\s+)*(?:net|front ?court|forecourt)\b/);
  const rearOrigin = has(/\b(?:from|at|near|in)\s+(?:the |my )?(?:rear|back(?:court)?|baseline)\b/);
  const doubles = has(/\b(doubles|partners?)\b/);
  const smash = has(/\bsmash\w*\b/);
  const serve = has(/\bserv(e|es|ed|ing|ice|er)\b/);
  const cross = has(/\b(cross ?court|diagonal|far (?:front )?corner)\b/);
  const returns = has(/\b(receiv\w*|return(?:s|ed|ing)?)\b/);

  if (has(/\b(grip|grips)\b/) && has(/\bchang\w*\b/) && has(/\b(forehand|backhand|handle|rally|between)\b/)) add('gripchange');
  if (has(/\b(lift\w*|lob\w*)\b/) && has(/\b(forehand|backhand)\b/) && !serve && !has(/\bdrill\w*|after\b/)) add(backhand ? 'backhand-lift' : 'lift');
  // Tactical context and court position decide between cards that share a stroke.
  if (doubles && has(/\bdefensive clear\b/) && has(/\b(formation|spread|forward|alongside|side by side)\b/)) add('doublesrotation');
  if (doubles && has(/\bafter\b.*\blift\w*\b/) && has(/\b(defen\w*|reposition\w*|move|partners?|both)\b/)) add('doubles-lift-reposition');
  if (doubles && smash && !has(/\bfront player\b/) && has(/\b(block\w*|intercept\w*|who covers|rear partner|after a doubles smash)\b/)) add('doubles-smash-cover');
  if (doubles && serve && has(/\b(setup|starting position|where.*server|server.*stand)\b/)) add('doubles-serve-position');
  if (doubles && has(/\b(smash\w*|attack\w*)\b/) && has(/\b(down the line|tramline)\b/)) add('doubles-attack-down-line');
  if (doubles && (smash || has(/\battack\w*\b/)) && cross) add('doubles-attack-crosscourt');
  if (smash && has(/\b(target|aim|place)\w*\b/) && has(/\b(between|sideline)\b/)) add('smash-angle');
  if (doubles && has(/\bfront player\b/) && has(/\bintercept\w*\b/)) add('frontcourtinter');
  if (deep && has(/\boverhead\b/) && has(/\bfoot\b/)) add('backcourt-footwork');
  if (serve && has(/\b(next|second|following|follow up)\s+shot\b/)) add('serve-next-shot');
  if (has(/\brally\b/) && has(/\b(points?|score|bonus)\b/) && has(/\b(drill|practi[cs]\w*|target)\b/)) add('rallypoints-drill');
  if (net && has(/\b(spin\w*|tumbl\w*|brush\w*|roll(?:ed|ing|s)?)\b/)) add('spinnet');
  if (net && has(/\b(float\w*|above|high)\b/) && has(/\b(put (?:it|the shuttle) away|punch\w* (?:it )?down|kill\w*)\b/)) add('netkill');
  if (doubles && has(/\bcall\w*\b/) && has(/\b(shuttle|mine|yours|collid\w*|same shot)\b/)) add('doublescomms');
  if (doubles && !has(/\b(clear|lift\w*|transition|switch\w*)\b/) && has(/\bdefen[cds]\w*\b/) && has(/\b(formation|stand|position|lining up)\w*\b/)) add('doublesdefence');
  if (serve && has(/\b(cones?|targets?)\b/) && has(/\b(practi[cs]\w*|zones?|aim\w*|drills?)\b/)) add('drills');
  if (serve && has(/\b(short|low)\b/) && !returns && !backhand && !has(/\b(drill\w*|target\w*|position\w*|after|flick|var\w*|server)\b/)) {
    add(has(/\bforehand\b/) ? 'forehand-short-serve' : 'shortserve');
  }
  if (has(/\bdrill\b|\b(practi[cs]e|practice)\b.*\b(with a partner|at home|target|switching positions)\b/)) {
    if (serve) add('drills');
    else if (has(/\bnet\b/) && has(/\b(feed|lift|partner)\w*\b/)) add('netdrills');
    else if(doubles && has(/\b(switch|movement|position|rotation)\w*\b/)) add('partnermovement-drill');
  }
  if (has(/\b(switch|rotat|transition|chang)\w*\b/) && has(/\bdefen[cs]\w*\b/) && has(/\battack\w*\b/)) add('doublesrotation');
  if (has(/\b(switch|chang|rotat)\w*\b/) && has(/\bgrips?\b/)) add('gripchange');
  if (has(/\bgrip\b/) && has(/\b(loose|tight|squeez)\w*\b/) && !has(/\b(net shot|lift|smash|serve)\b/)) add('grip-tension');
  if(has(/\b(grip|hold)\b.*\bracket\b.*\bbackhand\b/)) add('backhandgrip');
  if(has(/\bchasse\b/)) add('crossstep');
  if (has(/\bfootwork\b/) && deep && has(/\b(overhead|smash)\b/)) add('backcourt-footwork');
  if (has(/\b(cycle|rhythm)\b/) && has(/\b(footwork|split step|movement)\b/)) add('footwork-rhythm');
  if (has(/\bafter\b.*\bnet shot\b/)&&has(/\b(move|recover|get back|stuck|stay|return|first step)\w*\b/)) add('after-net-recovery');
  if (has(/\bbase position\b/) && has(/\b(return|recover)\w*\b/)) add('recovery');
  if (serve) {
    if (has(/\bflick\b|\b(surprise|series)\b.*\b(high|short) serve/)) add('serve-flick');
    else if (returns && doubles && !has(/\b(setup|server)\b/) && has(/\b(option|push|lift|tactic|return)\w*\b/)) add('serve-return-doubles');
    else if (returns && !has(/\bnext (shot|move)\b/) && has(/\b(short|low|pressure|racket)\b/)) add('servereturn');
    else if (has(/\bafter\b/) && has(/\b(position|ready|still|stand)\w*\b/) && !has(/\bserver\b/)) add('serve-next-shot');
    else if (backhand) add('backhand-serve');
  }
  if (backhand && /\bclear(?:s|ed|ing)?\b/.test(w) && (rearOrigin || has(/\boverhead\b/)) && !has(/\b(round|forehand|underarm|underhand)\b/)) add('backhand-clear');
  const opponentLifts = net && lift && has(/\b(?:opponents? (?:may |can |might )?lifts?|(?:draw|force|provoke) (?:a |the )?(?:short )?lift|set up (?:a |my )?smash)\b/);
  if (opponentLifts && smash) add('net-shot-short-lift');
  else if (net && (frontOrigin || !rearOrigin) && (lift || (deep && has(/\b(send|sent|push|reach)\w*\b/))) && !serve && !has(/\b(formation|both of us|side by side|practice|practise|drill)\b/)) add(backhand ? 'backhand-lift' : 'lift');
  if (net && !deep && backhand && has(/\b(place|short|soft|gentl|guide|drop|touch|shot)\w*\b/)) add('backhand-netshot');
  if (net && cross && !rearOrigin && !smash && !lift && !has(/\bserve\b/)) add('crosscourtnet');
  if (has(/\bdrop\b/) && cross && (rearOrigin || !net)) add('crosscourt-drop');
  if (has(/\b(drive|driving)\b/) && rearOrigin) add('flat-drive-rearcourt');
  if (has(/\b(same|identical|similar|disguis\w*)\b/) && has(/\b(overhead|swing|preparation)\b/) && has(/\b(smash|drop|clear|disguis\w*)\b/)) add('overhead');
  if (smash && !doubles && has(/\b(vary|varying|always|direction|variety)\b/)) add('smash-angle');
  if (has(/\bsingles\b/) && has(/\bclear\b/) && has(/\b(recover|base|time|pressure)\w*\b/)) add('singles-clear-time');
  if (has(/\bsingles\b/) && has(/\bopponent\b/) && has(/\b(move|moving|corner|caught)\w*\b/) && !has(/\b(front to back|rhythm)\b/)) add('singlestactics');
  return ids;
}

type Match = { card: TeachingCard; score: number };

function questionKey(text: string): string {
  const wording = han.test(text) ? chineseText(text).replace(/^\s*請問[，,、\s]*/, '') : text;
  return fold(wording.normalize('NFKC')).replace(/[?!.。]+$/, '').trim();
}

function chineseVocabulary(card: TeachingCard): Set<string> {
  const queries = chineseSearchQuestions[card.id] ?? [];
  return new Set(chineseTerms(chineseText([...card.aliases.filter(label => han.test(label)), ...queries].join(' '))));
}

export function makeCardSearch(cards: readonly TeachingCard[]) {
  const index = cards.map(card => {
    const labels = [card.title, ...card.aliases];
    const chineseLabels = labels.filter(label => han.test(label)).map(chineseText);
    return {
      card,
      labels: labels.map(tokens).filter(label => label.length > 0),
      phrases: labels.filter(label => tokens(label).length >= 2).map(label => ' ' + fold(label) + ' '),
      chinesePhrases: chineseLabels.map(label => label.replace(/\s/g, '')),
      chineseTopicWords: chineseVocabulary(card),
      passageTerms: new Set(tokens(card.passage)),
    };
  });
  const officialQuestions = new Map<string, TeachingCard>();
  for (const card of cards) {
    for (const question of [card.learnerQuestion, ...(chineseSearchQuestions[card.id] ?? [])]) {
      if (question) officialQuestions.set(questionKey(question), card);
    }
  }
  const frequency = new Map<string, number>();
  for (const row of index) {
    for (const term of row.chineseTopicWords) frequency.set(term, (frequency.get(term) ?? 0) + 1);
  }

  return (text: string, detected: readonly string[]): TeachingCard[] => {
    const officialCard = officialQuestions.get(questionKey(text));
    if (officialCard) return [officialCard];

    const query = new Set(tokens(text));
    const strong = new Set(intentTopics(text));
    if (/^rotation[.!?]?$/.test(fold(text))) strong.add('topic-doublesrotation');
    const zh = han.test(text) ? chineseText(text) : '';
    const joinedChinese = zh.replace(/\s/g, '');
    const chineseQuery = new Set(chineseTerms(zh));
    const found = new Set(detected);
    const wording = ' ' + fold(text).replace(/[^a-z]+/g, ' ').trim() + ' ';
    const matches: Match[] = [];
    for (const row of index) {
      const contextual = strong.has(row.card.id);
      const named = row.phrases.some(phrase => wording.includes(phrase));
      // Chinese journal entries often have no spaces between a stroke name and the surrounding words.
      const chineseMatch = Math.max(0, ...row.chinesePhrases.filter(phrase => joinedChinese.includes(phrase)).map(phrase => phrase.length));
      const shared = [...chineseQuery].filter(term => row.chineseTopicWords.has(term));
      // Require two distinctive clues before retrieving a card from loose Chinese wording.
      const distinctive = shared.filter(term => term.length >= 2 && frequency.get(term)! <= 8);
      const overlap = distinctive.length >= 2 ? shared.reduce((sum, term) => sum + 1 / frequency.get(term)!, 0) : 0;
      if (!contextual && !found.has(row.card.id) && !named && !chineseMatch && !overlap) continue;

      const labelScore = Math.max(0, ...row.labels.map(label => {
        const hits = label.filter(word => query.has(word)).length;
        return hits === label.length ? 5 + Math.min(hits, 5) : hits / label.length;
      }));
      const passageHits = [...query].filter(word => row.passageTerms.has(word)).length;
      // A complete mixed-language stroke name is more specific than its generic English half.
      const englishScore = (contextual ? 30 : 0) + labelScore + passageHits / (query.size + 1);
      const score = chineseMatch ? 40 + chineseMatch + overlap + englishScore / 100 : englishScore + overlap;
      matches.push({ card: row.card, score });
    }
    return matches.sort((a, b) => b.score - a.score).slice(0, 3).map(row => row.card);
  };
}

// Vocabulary for a question about technique. Concrete strokes, body parts,
// conditions and equipment still have to be present in that card's evidence.
const questionWords = new Set(
  'technique action hit purpose option options rally rallies court keep add follow called possible should technique first feet ball part shuttle about side vs as there happened think only also such after all too again says asked my yes no not execute differently either i comes sometimes'.split(' ')
);

// These coaching cards do not establish measurements, rules, diagnoses or the
// cause of a particular rally. Reject those requests even when an alias matches.
const externalScope = /\b(how (?:many|much|often|long|far|hard|heavy|high|wide|fast)|what (?:speed|weight|height|percentage)|\d+|degrees?|centimetres?|meters?|metres?|seconds?|minutes?|repetitions?|rules? of|fault|illegal|legal|allowed|injur\w*|pain\w*|sore\w*|why did|what caused|same as|hurts?|ache\w*|symptoms?|swollen|swell\w*|surgery|rehab\w*|fractur\w*|sprain\w*|always win|guarantee\w*|brand|shoe\w*|strings? tension|my fault)\b/;

// Related coaching terms used to ask about a fact in the passage. A question
// can express the fact in different words (e.g. "land" for "aim deep").
const scopeGroups = [
  'shout call mine yours', 'rule agreement agree', 'come comes came coming', 'move movement movements',
  'position positions formation base alongside stance', 'reset reposition repositioning recover', 'early ready preparation', 'next second', 'held hold grip', 'form shape v', 'disguise disguising deception', 'anticipate anticipates surprise', 'recover defensive defensively', 'stay stays staying stand', 'beside alongside side', 'begin start beginning begins', 'aim target corner', 'big small size backswing',
  'fall falls falling', 'change changes choice choosing different', 'footwork feet step lunge',
  'approach approaches moving lunge', 'travel travelling trajectory path direction diagonal',
  'direction horizontally angle across', 'reach reached reach', 'stretch stretches distance length',
  'first start starting hold', 'sometimes occasional', 'disrupt disrupting timing rhythm',
  'safe safer', 'vary differently different combine alternating alternately', 'cycle sequence rhythm',
  'option options choices choice', 'kept keeping keep', 'finishes finish ending kill',
  'land landing target aim placement', 'send deep', 'move follows lead', 'base position return', 'guide touch',
  'contact strike', 'forecourt front net', 'defence defensive defender',
  'relative behind ahead', 'target targeting', 'recognise record notes', 'link connect',
  'below low', 'near close', 'close tape low flight', 'prepare anticipate anticipates',
  'leave leaves', 'racket handle', 'hold grip', 'timing rhythm', 'mixing mix change',
  'practice practise drill', 'reply feed exchange', 'point facing face towards',
  'path shape trace tracing', 'observe review',
];
// A family of words can express the same facet in a question and a passage
// (e.g. travel/travels). Search aliases can identify the topic, but cannot
// independently establish that a source covers a different shot or condition.
function supportedTerms(card: TeachingCard): Set<string> {
  const text = [card.title, card.passage, card.learnerQuestion, card.appliesWhen].join(' ');
  const words = new Set(tokens(text));
  if (/\bgo back\b/i.test(text)) words.add('return');
  const literal = new Set(words);
  for (const group of scopeGroups) {
    const terms = tokens(group);
    if (terms.some(w => literal.has(w))) for (const word of terms) words.add(word);
  }
  if (card.category === 'drills') words.add('practice');
  return words;
}

// A note can introduce the situation before asking a short question, e.g.
// "My backhand was too strong. How do I keep it short?" Require the setup to
// use familiar coaching or journal language as well as checking the question.
const journalWords = new Set(
  'went but not asked wants weak strength hard today session feels messy knows reading stuck thought arrived drew float redirect feeds already getting took floated needs forgot practising given series practice practiced practised making saw tried turn choke hook get over next same late too fell coming deep back short slow about toward pressure under waiting right left still shuttle ball doing where asked instead drawing ahead below above straight reach return position forward fast hook hit net high knows stronger target flat choose played'.split(' ')
);

export function makeSourceCheck(cards: readonly TeachingCard[]) {
  const domain = new Set([...journalWords, ...questionWords]);
  for (const card of cards) {
    for (const word of tokens([card.title, card.passage, ...card.aliases].join(' '))) domain.add(word);
  }
  const byId = new Map(cards.map(card => [card.id, supportedTerms(card)]));
  // A complete alias names the card. Its individual words do not establish
  // that the passage covers another stroke, body part or playing situation.
  const englishAliases = new Map(cards.map(card => [card.id, card.aliases
    .filter(alias => !han.test(alias) && tokens(alias).length >= 2)
    .map(alias => ' ' + fold(alias) + ' ')]));
  const chineseById = new Map(cards.map(card => [card.id, chineseVocabulary(card)]));
  return (question: string, card: TeachingCard): boolean => {
    const wording = fold(question);
    if ([card.learnerQuestion, ...(chineseSearchQuestions[card.id] ?? [])]
      .some(example => example && questionKey(question) === questionKey(example))) return true;
    if (externalScope.test(wording)) return false;
    if (han.test(question)) {
      const query = chineseText(wording);
      if (!/[?？]|怎麼|什麼|何時|哪|是否|要不要|嗎/.test(query) ||
          /疼|受傷|痛|診斷|品牌|牌子|球鞋|磅數|規則|犯規|違規|合法|保證|一定贏|幾秒|幾次|幾公分|幾度|多少|\d/.test(query)) return false;
      const terms = new Set(chineseTerms(query));
      const allowed = chineseById.get(card.id);
      return !!allowed && terms.size >= 2 && [...terms].every(term => allowed.has(term)) &&
        tokens(query).every(term => byId.get(card.id)?.has(term) || questionWords.has(term));
    }
    if (!/\b(?:what|where|why|how|when|which|who|can|could|should|does|do|is|are)\b/.test(wording)) return false;
    const sentences = wording.match(/[^.!?]+[.!?]?/g)?.map(s => s.trim()).filter(Boolean) ?? [];
    const allowed = byId.get(card.id);
    if (!allowed) return false;
    return sentences.every((sentence, index) => {
      if (!sentence.endsWith('?') && index < sentences.length - 1) {
        return tokens(sentence).every(word => domain.has(word));
      }
      const wording = ' ' + sentence.replace(/[^a-z]+/g, ' ').trim() + ' ';
      const named = englishAliases.get(card.id)?.filter(alias => wording.includes(alias)) ?? [];
      const nameTerms = new Set(named.flatMap(tokens));
      return tokens(sentence).every(word => allowed.has(word) || nameTerms.has(word) || questionWords.has(word));
    });
  };
}
