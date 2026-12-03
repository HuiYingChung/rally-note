import type { TeachingCard } from './types';
import { chineseSearchQuestions } from './teaching-cards/search-queries';

const han = /\p{Script=Han}/u;

// Fold the character variants used in the card index without changing the displayed text.
const searchCharacters = new Map([
  '雙双 並并 進进 隊队 檔档 輪轮 轉转 換换 誰谁 網网 補补 場场 發发 時时 裡里 殺杀 線线 擊击 選选 點点',
  '對对 過过 撲扑 還还 攔拦 遠远 長长 擋挡 頭头 頂顶 與与 動动 繞绕 變变 準准 備备 勢势 預预 墊垫 啟启',
  '節节 擇择 鬆松 緊紧 鍋锅 蒼苍 蠅蝇 單单 調调 個个 爭争 間间 組组 練练 習习 標标 區区 餵喂 壓压 著着',
  '來来 強强 員员 搶抢 開开 輸输 麼么 賽赛 現现 勝胜 嗎吗 誤误 兩两 斷断 揮挥 機机 貼贴 桿杆 沒没 軌轨',
  '跡迹 髖髋 為为 體体 拋抛 無无 觀观 饋馈 計计 給给 較较 讓让 實实 應应 該该 們们 邊边 負负 責责 顆颗',
  '聲声 圍围 這这 從从 飛飞 決决 經经 衝冲 樣样 顧顾 種种 會会 響响 側侧 淺浅 總总 適适 慣惯 亂乱 結结',
  '況况 製制 減减 訂订 卻却 記记 紀纪 錄录 錯错 觸触 帶带 輕轻 搆构 筆笔 寫写 腳脚 說说 彎弯 順顺 幫帮',
  '擠挤 別别 隻只 連连 續续 擺摆 離离 設设 約约 穩稳 臨临 聽听 請请 專专 夠够 檢检 覺觉 後后 於于 徵征',
  '夥伙 傷伤 診诊 數数 幾几 規规 則则 違违 證证 贏赢 價价 療疗 腦脑 併并 麽么 慮虑 購购 買买 醫医 網网',
  '盤盘 軟软 體体 銷销 歷历 賣卖 費费 積积 級级',
].join(' ').split(' ').map(pair => [pair[0], pair[1]] as const));
const foldChineseScript = (value: string) => value.replace(/\p{Script=Han}/gu, character => searchCharacters.get(character) ?? character);

// Learners often write the name of the stroke in English inside a Chinese note.
const bilingualTerms: Array<[RegExp, string]> = [
  [/\bgrip rotation\b/g, '正反手換握'],
  [/(?:前臂|手臂|肩膀|身體|手腕)\s*rotation\b/g, '旋轉'],
  [/\b(?:forearm|shoulder|hip|body|wrist) rotation\b/g, '旋轉'],
  [/\bdefensive lift\b/g, '防守挑球'], [/\boverhead drop(?: shot)?\b/g, '頭頂吊球'],
  [/\b(?:short|low) serve\b/g, '發短球'], [/\b(?:high|long) serve\b/g, '發高遠球'],
  [/\bflick serve\b/g, '偷發後場'], [/\bgrips?\b/g, '握拍'],
  [/\b(?:doubles )?rotation\b/g, '輪轉'], [/\bdoubles\b/g, '雙打'], [/\bsingles\b/g, '單打'],
  [/\bfootwork\b/g, '步法'], [/\bsplit[ -]step\b/g, '分腿墊步'], [/\bnet shots?\b/g, '放網'],
  [/\bdrop shots?\b/g, '吊球'], [/\bbackhand\b/g, '反手'], [/\bforehand\b/g, '正手'],
  [/\bsmash(?:es)?\b/g, '殺球'], [/\bdrives?\b/g, '平抽球'], [/\bclears?\b/g, '高遠球'],
  [/\blifts?\b/g, '挑球'], [/\bpartner\b/g, '搭檔'],
  [/\bnet\b/g, '網'], [/\btape\b/g, '網帶'], [/\bshaft\b/g, '拍桿'],
];
function chineseText(text: string): string {
  let normalized = text.normalize('NFKC').toLowerCase();
  for (const [term, translation] of bilingualTerms) normalized = normalized.replace(term, translation);
  return foldChineseScript(normalized).replace(/队友/g, '搭档').replace(/怎样|如何/g, '怎么').replace(/换站位/g, '换位').replace(/臺/g, '台');
}
const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh', { granularity: 'word' }) : undefined;
const chineseFillers = new Set(foldChineseScript('我 我們 你 你們 他 他們 自己 的 得 地 了 著 是 在 於 也 又 有 和 跟 與 並 就 去 到 那 這 這時 時 時候 一個 一下 今天 剛剛 有點 教練 說 想 想要 知道 請 請問 問 該 應該 可以 能 要 需要 怎麼 什麼 哪裡 哪個 哪一個 何時 什麼時候 為什麼 嗎 呢 會 能不能 是不是 來 把 球 時機').split(' '));
function chineseTerms(text: string): string[] {
  if (!segmenter) return []; // Exact aliases and reviewed questions still work on older browsers.
  return Array.from(segmenter.segment(text), s => s.segment)
    .filter(term => han.test(term) && !chineseFillers.has(term));
}

export function fold(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/['’]s\b/g, '').replace(/[-‐‑–—]/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/\bpractis(?=e|ing)/g, 'practic').replace(/\b(def|off)ence\b/g, '$1ense')
    .replace(/\bcentre(s?)\b/g, 'center$1').replace(/\bracquet(s?)\b/g, 'racket$1')
    .replace(/\b(?:shuttlecock|birdie)(s?)\b/g, 'shuttle$1').replace(/\brecogni[sz](?=e|ing)/g, 'recognis')
    .replace(/\blefty\b/g, 'left handed').replace(/\bfoot work\b/g, 'footwork');
}

export function withoutOffCourtTerms(text: string): string {
  // A journal entry can mention a commute or computer repair alongside a stroke.
  return text.replace(/[^.!?;\n。！？；]+/g, sentence => {
    const wording = sentence.replace(/\b(?:airport[-\s]+shuttles?|shuttle[-\s]+bus(?:es)?|browser[-\s]+(?:history|cache)|cloud[-\s]+storage)\b/gi, ' ');
    if (!/\b(?:laptops?|computers?|disks?|storage|replac(?:e|ed|ing)|format(?:ted|ting)?|install(?:ed|ing)?|backups?)\b/i.test(sentence)) return wording;
    return wording.replace(/\b(?:hard|flash|solid[-\s]+state)[-\s]+drives?\b/gi, ' ');
  });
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
  'drop drops dropping', 'touch touching touched', 'lunge lunges lunging lunged', 'earn earns earned',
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
const common = new Set(('a an the this that these those it its i me my mine we us our ours you your yours he she they their them themselves myself yourself ourselves both each one other same another should shall can could would will may do does did doing is am are was were be being been have had has get gets got getting give gives use uses used using do how what why where who when which there then than so if of for to as on by with from at in into through and or while when before after during around out up down off over from instead for against just as an still even always most more much many enough should usually generally generally typically normally usual typical recommended recommend recommendation source badminton game games players player today yesterday coach coaching told taught said want wants need needs need know looks look like seem trying tried try what would good best better that some get make makes made take takes taking go goes going do could situation often every suppose supposing example').split(' '));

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
  // Distinguish a choice between two forecourt replies from instructions for executing a lift.
  const comparingNetReplies = net && has(/\b(or|versus|options?|choos\w*)\b/) &&
    has(/\b(soft\w*|net shot)\b/) && (lift || (deep && has(/\bhigh\b/))) && !serve;

  if (has(/\b(grip|grips)\b/) && has(/\bchang\w*\b/) && has(/\b(forehand|backhand|handle|rally|between)\b/)) add('gripchange');
  if (has(/\b(lift\w*|lob\w*)\b/) && has(/\b(forehand|backhand)\b/) && !serve && !has(/\bdrill\w*|after\b/)) add(backhand ? 'backhand-lift' : 'lift');
  // Tactical context and court position decide between cards that share a stroke.
  if (doubles && has(/\bdefensive clear\b/) && has(/\b(formation|spread|forward|alongside|side by side)\b/)) add('doublesrotation');
  if (doubles && has(/\bafter\b.*\blift\w*\b/) && has(/\b(defen\w*|reposition\w*|move|partners?|both)\b/)) add('doubles-lift-reposition');
  if (doubles && has(/\b(?:i|we) (?:have |just |already )*lifted\b/) &&
      has(/\b(?:cover|defend|position|stand|spread)\w*\b/) && has(/\b(?:their|next|opponent\w*) (?:next )?(?:smash|attack)\b/)) add('doubles-lift-reposition');
  if (has(/\b(?:defenders|defending partners)\b/) && has(/\b(?:between|middle)\b/) &&
      has(/\bforehand\b/) && has(/\b(?:which|whose|who|priority)\b/)) add('midcourt-coverage');
  if (has(/\b(?:small|little|quick) (?:hop|bounce)\b/) &&
      has(/\b(?:opponent|other player) (?:is about to |is |starts to )?(?:swing|hit|strik)\w*\b/)) add('splitstep');
  if (doubles && smash && !has(/\bfront player\b/) && has(/\b(block\w*|intercept\w*|who covers|rear partner|after a doubles smash)\b/)) add('doubles-smash-cover');
  if (doubles && serve && has(/\b(setup|starting position|where.*server|server.*stand)\b/)) add('doubles-serve-position');
  if (doubles && has(/\b(smash\w*|attack\w*)\b/) && has(/\b(down the line|tramline)\b/)) add('doubles-attack-down-line');
  if (doubles && (smash || has(/\battack\w*\b/)) && cross) add('doubles-attack-crosscourt');
  if (smash && has(/\b(target|aim|place)\w*\b/) && has(/\b(between|sideline)\b/)) add('smash-angle');
  if (smash && returns && has(/\b(?:practic\w*|drill|train\w*)\b/)) add('smash-return-game');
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
  if (has(/\b(?:after|once|finish\w*)\b.*\bnet shot\b/) && has(/\b(move|recover|get back|stuck|stay|return|first step|base)\w*\b/)) add('after-net-recovery');
  if (has(/\bbase position\b/) && has(/\b(return|recover)\w*\b/)) add('recovery');
  if (serve) {
    if (has(/\bflick\b|\b(surprise|series)\b.*\b(high|short) serve/)) add('serve-flick');
    else if (returns && doubles && !has(/\b(setup|server)\b/) && has(/\b(doubles|option|push|lift|tactic)\w*\b/)) add('serve-return-doubles');
    else if (returns && !has(/\bnext (shot|move)\b/) && has(/\b(short|low|pressure|racket)\b/)) add('servereturn');
    else if (has(/\bafter\b/) && has(/\b(position|ready|still|stand)\w*\b/) && !has(/\bserver\b/)) add('serve-next-shot');
    else if (backhand) add('backhand-serve');
  }
  if (backhand && /\bclear(?:s|ed|ing)?\b/.test(w) && (rearOrigin || has(/\boverhead\b/)) && !has(/\b(round|forehand|underarm|underhand)\b/)) add('backhand-clear');
  const opponentLifts = net && lift && has(/\b(?:opponents? (?:may |can |might )?lifts?|(?:draw|force|provoke) (?:a |the )?(?:short )?lift|set up (?:a |my )?smash)\b/);
  if (comparingNetReplies) add('netshotselection');
  else if (opponentLifts && smash) add('net-shot-short-lift');
  else if (net && (frontOrigin || !rearOrigin) && (lift || (deep && has(/\b(send|sent|push|reach)\w*\b/))) && !serve && !has(/\b(formation|both of us|side by side|practice|practise|drill)\b/)) add(backhand ? 'backhand-lift' : 'lift');
  if (net && !deep && backhand && has(/\b(place|short|soft|gentl|guide|drop|touch|shot)\w*\b/)) add('backhand-netshot');
  if (net && cross && !rearOrigin && !smash && !lift && !has(/\bserve\b/)) add('crosscourtnet');
  if (has(/\bdrop\b/) && cross && (rearOrigin || !net)) add('crosscourt-drop');
  if (has(/\b(drive|driving)\b/) && rearOrigin) add('flat-drive-rearcourt');
  if (has(/\b(same|identical|similar|disguis\w*|looks? like)\b/) && has(/\b(overhead|swing|preparation)\b/) && has(/\b(smash|drop|clear|disguis\w*)\b/)) add('overhead');
  if (smash && !doubles && has(/\b(vary|varying|always|direction|variety)\b/)) add('smash-angle');
  if (has(/\bsingles\b/) && has(/\bclear\b/) && has(/\b(recover|base|time|pressure)\w*\b/)) add('singles-clear-time');
  if (has(/\bsingles\b/) && has(/\bopponent\b/) && has(/\b(move|moving|corner|caught)\w*\b/) && !has(/\b(front to back|rhythm)\b/)) add('singlestactics');
  // General movement practice can lead to the rhythm card without assigning a particular step.
  if (!ids.length && has(/\bfootwork\b/) && (w === 'footwork' ||
    has(/\b(?:switch|alternat|chang)\w* (?:my |our |their |the )?(?:feet|legs)\b|\b(?:quick|fast|repeated|alternating) steps\b/))) add('footwork-rhythm');
  return ids;
}

// Use a combination of stroke, court position and the action the learner asks about.
// The same lift can be the shot to practise, an alternative reply, or the reason to reposition.
function chineseStrokeContext(text: string): string {
  const clauses = text.split(/[,，;；。.!?？！]/).map(clause => clause.trim()).filter(Boolean);
  if (clauses.length < 2) return text;
  const ownShot = clauses.findLastIndex(clause =>
    /^(?:我|自己).{0,14}(?:准备|想|要|打算).{0,6}(?:杀球|扣杀|吊球|放网|高远球|挑球)/.test(clause));
  const focus = clauses.filter((clause, i) => {
    if (/^(?:而?不是|而非|并非)/.test(clause)) return false;
    const opponentShot = /^(?:对手|对方|对面|他们).{0,14}(?:挑|杀球|吊球|放网)/.test(clause);
    return !opponentShot || i >= ownShot;
  });
  return focus.length ? focus.join('，') : text;
}

function chineseIntent(text: string): string | undefined {
  const words = text.replace(/\s+/g, '');
  const net = /网前|前场|网带|近网|放网/.test(words);
  const lift = /挑[球高深远起到往出回过向]|高挑/.test(words);
  const opponentsLift = /(?:对手|对方|对面|他们)[^我,，。?!]{0,12}挑/.test(words);
  const pair = /双打|搭档|我们两|我们俩/.test(words);
  if (/发[長长]球|[長长]发球|发高远球|高远发球/.test(words)) {
    return /接(?:对方的?)?发|接[長长]发球/.test(words) ? 'topic-servereturn' : 'topic-longserve';
  }
  if (/步法|步伐/.test(words) && !/弓步|跨步|交叉步|垫步|分腿|启动步|观察/.test(words) &&
      /练|节奏|换脚|换腿|交替|轮流|^(?:步法|步伐)$/.test(words)) return 'topic-footwork-rhythm';
  const incomingSmash = /(?:对手|对方|对面|他们|搭档)[^我接挡防,，。;；?!]{0,12}(?:杀球|扣杀|杀向|杀过来)/.test(words);
  if (incomingSmash && /反手(?:把球|用拍|将球|来|去)?(?:挡|接|防守)/.test(words)) return 'topic-backhand-smash-defence';
  if (pair && lift && !opponentsLift && /解围|防守挑|退防|接杀|防.{0,8}杀球/.test(words) &&
      /站|位|并排|分边|分守/.test(words)) return 'topic-doubles-lift-reposition';
  if (net && /放网|轻放|放[小球]|轻.{0,3}过网/.test(words) && /挑/.test(words) &&
      /还是|或者|除了|二选|选择|也可以/.test(words)) return 'topic-netshotselection';
  if (net && lift && !opponentsLift && /反手/.test(words)) return 'topic-backhand-lift';
  if (!net && /反手/.test(words) && /高远球/.test(words) &&
      /(?:从|在|退到)(?:反手|我的)?后场|后场反手/.test(words)) return 'topic-backhand-clear';
  if (/垫步|分腿跳|启动步/.test(words) && /对手.{0,8}(挥拍|击球|出手)|击球时机/.test(words)) return 'topic-splitstep';
  if (/放网|网前|放完小球/.test(words) && /弓步|跨步|前脚/.test(words) &&
      /回位|回到|推回|蹬回|收回|回中/.test(words)) return 'topic-after-net-recovery';
  if (net && /握|抓拍/.test(words) && /靠近拍杆|往拍杆|握短|握在拍柄前端/.test(words) &&
      !/食指|锅柄/.test(words)) return 'topic-short-grip';
  if (/正手/.test(words) && /反手/.test(words) && /握|拍柄/.test(words) &&
      /换|切换|转动拍柄/.test(words)) return 'topic-gripchange';
  if (/吊球/.test(words) && /杀球/.test(words) && /伪装|假[裝装]|假动作|看起来.{0,8}一样|相同.{0,4}准备/.test(words)) return 'topic-overhead';
}

type Match = { card: TeachingCard; score: number; fallback: boolean };

function questionKey(text: string): string {
  const wording = han.test(text) ? chineseText(text).replace(/^\s*请问[，,、\s]*/, '') :
    fold(text).replace(/^(?:(?:in|for) badminton\b[, :]*|please(?:[, ]+)|(?:could|can) you (?:please )?tell me\s+)+/, '');
  return fold(wording.normalize('NFKC')).replace(/[?!.。]+$/, '').trim();
}

function chineseVocabulary(card: TeachingCard): Set<string> {
  const queries = chineseSearchQuestions[card.id] ?? [];
  return new Set(chineseTerms(chineseText([...card.aliases.filter(label => han.test(label)), ...queries].join(' '))));
}

export function makeCardSearch(cards: readonly TeachingCard[]) {
  const generalFootwork = cards.find(card => card.id === 'topic-footwork-rhythm');
  const index = cards.map(card => {
    const labels = [card.title, ...card.aliases];
    const chineseLabels = labels.filter(label => han.test(label)).map(chineseText);
    return {
      card,
      labels: labels.map(tokens).filter(label => label.length > 0),
      phrases: labels.filter(label => tokens(label).length >= 2).map(label => ' ' + fold(label) + ' '),
      chinesePhrases: chineseLabels.map(label => label.replace(/\s/g, '')),
      chineseTopicWords: chineseVocabulary(card),
      englishTopicWords: new Set(tokens([card.title, card.learnerQuestion, card.passage, ...card.aliases].join(' '))),
      passageTerms: new Set(tokens(card.passage)),
    };
  });
  const officialQuestions = new Map<string, TeachingCard>();
  const exactLabels = new Map<string, TeachingCard[]>();
  for (const card of cards) {
    for (const key of new Set([card.title, ...card.aliases].map(questionKey))) {
      exactLabels.set(key, [...(exactLabels.get(key) ?? []), card]);
    }
    for (const question of [card.learnerQuestion, ...(chineseSearchQuestions[card.id] ?? [])]) {
      if (question) officialQuestions.set(questionKey(question), card);
    }
  }
  const frequency = new Map<string, number>();
  const englishFrequency = new Map<string, number>();
  for (const row of index) {
    for (const term of row.chineseTopicWords) frequency.set(term, (frequency.get(term) ?? 0) + 1);
    for (const term of row.englishTopicWords) englishFrequency.set(term, (englishFrequency.get(term) ?? 0) + 1);
  }

  return (input: string, detected: readonly string[], purpose: 'related' | 'source' | 'topics' | 'exact' = 'related'): TeachingCard[] => {
    const text = withoutOffCourtTerms(input);
    const key = questionKey(text);
    const officialCard = officialQuestions.get(key);
    if (officialCard) return [officialCard];
    const namedCards = exactLabels.get(key);
    if (namedCards) return namedCards.slice(0, 3);
    if (purpose === 'exact') return [];

    const query = new Set(tokens(text));
    const strong = new Set(intentTopics(text));
    if (/^rotation[.!?]?$/.test(fold(text))) strong.add('topic-doublesrotation');
    const zh = han.test(text) ? chineseStrokeContext(chineseText(text)) : '';
    const specificChinese = zh ? chineseIntent(zh) : undefined;
    if (purpose === 'topics' && specificChinese) return cards.filter(card => card.id === specificChinese);
    const joinedChinese = zh.replace(/\s/g, '');
    const chineseQuery = new Set(chineseTerms(zh));
    const rareWords = [...query].filter(term => (englishFrequency.get(term) ?? Infinity) <= 12);
    const found = new Set(detected);
    const wording = ' ' + fold(text).replace(/[^a-z]+/g, ' ').trim() + ' ';
    const matches: Match[] = [];
    for (const row of index) {
      const contextual = strong.has(row.card.id) || row.card.id === specificChinese;
      const named = row.phrases.some(phrase => wording.includes(phrase));
      // Chinese journal entries often have no spaces between a stroke name and the surrounding words.
      const chineseMatch = Math.max(0, ...row.chinesePhrases.filter(phrase => joinedChinese.includes(phrase)).map(phrase => phrase.length));
      // A related reading can share vocabulary with a drill the learner did not practise.
      if (purpose === 'topics' && !contextual && !found.has(row.card.id) && !named && !chineseMatch) continue;
      const shared = [...chineseQuery].filter(term => row.chineseTopicWords.has(term));
      // Require two distinctive clues before retrieving a card from loose Chinese wording.
      const distinctive = shared.filter(term => term.length >= 2 && frequency.get(term)! <= 8);
      const overlap = distinctive.length >= 2 ? shared.reduce((sum, term) => sum + 1 / frequency.get(term)!, 0) : 0;
      // When the learner never names the stroke, two uncommon details can still identify a candidate.
      const clues = rareWords.filter(word => row.englishTopicWords.has(word));
      const covered = [...query].filter(word => row.englishTopicWords.has(word)).length;
      const lexical = clues.length >= 2 && clues.length >= rareWords.length / 2 && covered >= query.size / 2
        ? clues.reduce((sum, word) => sum + 1 / englishFrequency.get(word)!, 0) : 0;
      const fallback = !contextual && !found.has(row.card.id) && !named && !chineseMatch && !overlap;
      if (fallback && !lexical) continue;

      const labelScore = Math.max(0, ...row.labels.map(label => {
        const hits = label.filter(word => query.has(word)).length;
        return hits === label.length ? 5 + Math.min(hits, 5) : hits / label.length;
      }));
      const passageHits = [...query].filter(word => row.passageTerms.has(word)).length;
      // A complete mixed-language stroke name is more specific than its generic English half.
      const englishScore = (contextual ? 30 : 0) + labelScore + passageHits / (query.size + 1) + (fallback ? lexical : 0);
      const score = chineseMatch ? 40 + chineseMatch + overlap + englishScore / 100 : englishScore + overlap;
      matches.push({ card: row.card, score, fallback });
    }
    // An explicitly named general topic is enough to recommend reading, even when no specific step was described.
    if (!matches.length && purpose !== 'source' && generalFootwork && /\bfootwork\b/.test(key) && !externalScope.test(key)) {
      return [generalFootwork];
    }
    return matches.sort((a, b) => Number(b.card.id === specificChinese) - Number(a.card.id === specificChinese) ||
      Number(a.fallback) - Number(b.fallback) || b.score - a.score)
      .slice(0, purpose === 'topics' ? matches.length : 3).map(row => row.card);
  };
}

// Vocabulary for a question about technique. Concrete strokes, body parts,
// conditions and equipment still have to be present in that card's evidence.
const questionWords = new Set(
  'technique action hit purpose option options rally rallies court keep add follow called possible should technique first feet ball part shuttle about side vs as there happened think only also such after all too again says asked my yes no not execute differently either i comes sometimes once toward towards'.split(' ')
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
  'path shape trace tracing', 'observe review', 'turn twist', 'small little',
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
    // A coaching passage cannot identify the learner's partner or observe a previous shot.
    if (/\b(?:who (?:is|was|are|were) (?:my|our) (?:partner|opponent|coach)s?|did (?:i|we|my (?:partner|coach|opponent))\b)/.test(wording)) return false;
    if (/\b(?:at|during|in) (?:my|our) (?:last |previous )?(?:practice|match|lesson|session|game)\b/.test(wording) &&
        !/\b(?:should|could|can|would|might)\b/.test(wording)) return false;
    if (card.id === 'topic-smash' && /\b(?:return(?:ing)?|receiv(?:e|ing)|defend(?:ing)?|block(?:ing)?)\b[^.?!]*\bsmash\b|\bsmash (?:return|defen[cs]e)\b/.test(wording)) return false;
    if (han.test(question)) {
      const query = chineseText(wording);
      if (!/[?？]|怎么|什么|何时|哪|是否|要不要|吗/.test(query) ||
          /疼|受伤|痛|诊断|品牌|牌子|球鞋|磅数|规则|犯规|违规|合法|保证|一定赢|几秒|几次|几公分|几度|多少|\d/.test(query)) return false;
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
