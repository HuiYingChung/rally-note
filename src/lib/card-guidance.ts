import { additionalTeachingCards } from './teaching-cards';

// Category keys are stable across catalog and IndexedDB revisions.
export const teachingCategories = {
  doubles: "Doubles positioning and partner coordination",
  forecourt: "Forecourt and net shots",
  rearcourt: "Rear-court and midcourt shots",
  footwork: "Footwork and recovery",
  service: "Serve and return of serve",
  grip: "Grip and racket control",
  singles: "Singles tactics and placement",
  drills: "Repeatable practice drills",
} as const;

export interface CardGuidance {
  category: keyof typeof teachingCategories;
  learnerQuestion: string;
  appliesWhen: string;
}

export const guidanceByCardId: Readonly<Record<string, CardGuidance>> = {
  // Doubles positioning and partner coordination
  "topic-doublesdefence": {
    category: "doubles",
    learnerQuestion: "Where do partners stand when defending in doubles?",
    appliesWhen: "Both partners are preparing to defend the width of the court.",
  },
  "topic-doublesattack": {
    category: "doubles",
    learnerQuestion: "Where should each partner stand in an attacking doubles formation?",
    appliesWhen: "One partner can attack from the rear while the other covers the net.",
  },
  "topic-doublescomms": {
    category: "doubles",
    learnerQuestion: "When should I call for a shuttle that either doubles partner can reach?",
    appliesWhen: "Both partners are moving towards the same shuttle.",
  },
  "topic-doublesrotation": {
    category: "doubles",
    learnerQuestion: "How does our doubles formation change when the other pair lifts after our defensive clear?",
    appliesWhen: "The attack is changing hands during a doubles rally.",
  },
  "topic-midcourt-coverage": {
    category: "doubles",
    learnerQuestion: "Who can take a shuttle that comes down the middle between two doubles defenders?",
    appliesWhen: "A shuttle is travelling into the gap between two defenders.",
  },
  "topic-doubles-partner-cover": {
    category: "doubles",
    learnerQuestion: "Where should I move when my partner goes forward to attack the net?",
    appliesWhen: "A partner is moving forward and the rear court needs cover.",
  },
  "topic-doubles-serve-position": {
    category: "doubles",
    learnerQuestion: "Where does the server’s partner usually stand at the start of a doubles rally?",
    appliesWhen: "A doubles pair is setting up to serve and cover the return.",
  },
  "topic-doubles-smash-cover": {
    category: "doubles",
    learnerQuestion: "Which return should the front player watch for after a partner smashes?",
    appliesWhen: "The rear partner has just played a smash.",
  },
  "topic-doubles-lift-reposition": {
    category: "doubles",
    learnerQuestion: "Where should we move after a defensive lift in doubles?",
    appliesWhen: "A pair has lifted and expects the opponents to attack.",
  },
  "topic-doubles-attack-down-line": {
    category: "doubles",
    learnerQuestion: "Where does a down-the-line attack go from the right sideline?",
    appliesWhen: "A doubles attacker wants to aim straight at the defender ahead.",
  },
  "topic-doubles-shot-selection": {
    category: "doubles",
    learnerQuestion: "How does shuttle height affect whether I can hit down in doubles?",
    appliesWhen: "A doubles player is choosing a reply to a high or low shuttle.",
  },
  "topic-doubles-attack-crosscourt": {
    category: "doubles",
    learnerQuestion: "Where is the target for a cross-court attack from the sideline in doubles?",
    appliesWhen: "An attacker wants to reach the defender on the opposite side.",
  },

  // Forecourt and net shots
  "topic-netshot": {
    category: "forecourt",
    learnerQuestion: "How can I play a soft forehand net shot from below the tape?",
    appliesWhen: "The shuttle is low on the forehand side, close to the net.",
  },
  "topic-backhand-netshot": {
    category: "forecourt",
    learnerQuestion: "What kind of backswing should I use for a backhand net shot?",
    appliesWhen: "Two partners are practising a backhand-only net exchange.",
  },
  "topic-lift": {
    category: "forecourt",
    learnerQuestion: "Where should a forehand lift from the net travel?",
    appliesWhen: "A forehand lift from the front court can buy recovery time.",
  },
  "topic-backhand-lift": {
    category: "forecourt",
    learnerQuestion: "How do I guide a low shuttle on a backhand lift from the forecourt?",
    appliesWhen: "A low shuttle has reached the backhand side near the net.",
  },
  "topic-netpush": {
    category: "forecourt",
    learnerQuestion: "Where should I aim a net push when the shuttle is near tape height?",
    appliesWhen: "An opponent is waiting at the net and the shuttle can travel relatively flat.",
  },
  "topic-netkill": {
    category: "forecourt",
    learnerQuestion: "When is the shuttle high enough for a downward net kill?",
    appliesWhen: "A loose shuttle is sitting above the tape in front of the player.",
  },
  "topic-crosscourtnet": {
    category: "forecourt",
    learnerQuestion: "How can I direct a cross-court net shot towards the opposite net post?",
    appliesWhen: "A forecourt player wants the shuttle to land in the opposite front corner.",
  },
  "topic-spinnet": {
    category: "forecourt",
    learnerQuestion: "Why brush across the shuttle on a spinning net shot?",
    appliesWhen: "A player is practising how to make a short net reply tumble.",
  },
  "topic-netshotselection": {
    category: "forecourt",
    learnerQuestion: "Which forecourt replies can I play when the shuttle is below the tape?",
    appliesWhen: "A player at the net is deciding between a soft reply and a deep lift.",
  },
  "topic-frontcourtinter": {
    category: "forecourt",
    learnerQuestion: "Which replies can the front player intercept after a partner attacks from the rear?",
    appliesWhen: "A front player is reading the reply to a partner’s smash or drop.",
  },

  // Rear-court and midcourt shots
  "topic-clear": {
    category: "rearcourt",
    learnerQuestion: "How do I prepare for a forehand overhead clear to the baseline?",
    appliesWhen: "A player has an overhead forehand contact and wants depth.",
  },
  "topic-backhand-clear": {
    category: "rearcourt",
    learnerQuestion: "How can I send a backhand clear deep from the rear court?",
    appliesWhen: "A rear-court shuttle is beyond the reach of the forehand.",
  },
  "topic-drive": {
    category: "rearcourt",
    learnerQuestion: "Which trajectory should a drive follow in a quick midcourt exchange?",
    appliesWhen: "The shuttle is being exchanged quickly through midcourt.",
  },
  "topic-smash": {
    category: "rearcourt",
    learnerQuestion: "Where should I contact the shuttle for a steep smash?",
    appliesWhen: "A descending shuttle is high enough for an overhead attack.",
  },
  "topic-dropshot": {
    category: "rearcourt",
    learnerQuestion: "Where should an overhead drop land when my opponent is waiting deep?",
    appliesWhen: "A rear-court attacker wants to draw a deep receiver forward.",
  },
  "topic-overhead": {
    category: "rearcourt",
    learnerQuestion: "How can I disguise an overhead drop using my smash preparation?",
    appliesWhen: "A player is comparing the preparation for two overhead shots.",
  },
  "topic-round-the-head": {
    category: "rearcourt",
    learnerQuestion: "When can I use a round-the-head forehand from my backhand rear corner?",
    appliesWhen: "A player has reached the backhand rear corner early.",
  },
  "topic-smash-angle": {
    category: "rearcourt",
    learnerQuestion: "What targets can I use to vary my smash placement?",
    appliesWhen: "A player is practising smash accuracy and changing target.",
  },
  "topic-crosscourt-drop": {
    category: "rearcourt",
    learnerQuestion: "How can I send an overhead drop to the opposite front corner?",
    appliesWhen: "A rear-court player wants to disguise a diagonal drop.",
  },
  "topic-flat-drive-rearcourt": {
    category: "rearcourt",
    learnerQuestion: "How can I recognise a flat drive played from the rear court?",
    appliesWhen: "A player is labelling the contact location and flight of a shot in a note.",
  },

  // Footwork and recovery
  "topic-readystance": {
    category: "footwork",
    learnerQuestion: "When should I return to my ready stance?",
    appliesWhen: "A player has finished a shot and is waiting to read the reply.",
  },
  "topic-splitstep": {
    category: "footwork",
    learnerQuestion: "When should I begin the split step relative to my opponent’s stroke?",
    appliesWhen: "A player is preparing to push off as the opponent strikes.",
  },
  "topic-recovery": {
    category: "footwork",
    learnerQuestion: "Where should I recover between shots in singles?",
    appliesWhen: "A singles player is returning to a base to cover the likely reply.",
  },
  "topic-footwork": {
    category: "footwork",
    learnerQuestion: "How can I stop to play a short shuttle at the end of a front-court lunge?",
    appliesWhen: "A player is reaching forward for a short shuttle.",
  },
  "topic-crossstep": {
    category: "footwork",
    learnerQuestion: "How does the trailing foot move in a chassé compared with a cross-behind step?",
    appliesWhen: "A player is comparing two movement patterns during footwork practice.",
  },
  "topic-backcourt-footwork": {
    category: "footwork",
    learnerQuestion: "How should I turn my body when moving back for a forehand overhead?",
    appliesWhen: "A player is travelling to a rear-court forehand contact.",
  },
  "topic-after-net-recovery": {
    category: "footwork",
    learnerQuestion: "How should I recover from my lunge after a net shot?",
    appliesWhen: "A player has just made contact at the net and needs to regain base.",
  },
  "topic-footwork-rhythm": {
    category: "footwork",
    learnerQuestion: "How can I link my approach, stroke and recovery in a practice rally?",
    appliesWhen: "A player is working on the rhythm between consecutive contacts.",
  },

  // Serve and return of serve
  "topic-shortserve": {
    category: "service",
    learnerQuestion: "Where should a short serve land in the opposite service box?",
    appliesWhen: "A server wants a low flight and a short landing point.",
  },
  "topic-longserve": {
    category: "service",
    learnerQuestion: "Where do I aim a high long serve in singles?",
    appliesWhen: "A singles server wants to move the receiver away from the net.",
  },
  "topic-serveplacement": {
    category: "service",
    learnerQuestion: "How can I vary the depth of my serves?",
    appliesWhen: "A receiver has been seeing the same serve length.",
  },
  "topic-servereturn": {
    category: "service",
    learnerQuestion: "What return options do I have when a short serve reaches me low?",
    appliesWhen: "A receiver is reading the height of a short serve.",
  },
  "topic-backhand-serve": {
    category: "service",
    learnerQuestion: "How should I hold the shuttle and use my thumb for a backhand short serve?",
    appliesWhen: "A server is practising the preparation for a low backhand serve.",
  },
  "topic-serve-next-shot": {
    category: "service",
    learnerQuestion: "How can serve placement help me plan my next shot?",
    appliesWhen: "A server is deciding which space a return may open.",
  },
  "topic-serve-flick": {
    category: "service",
    learnerQuestion: "When might a flick serve help in doubles?",
    appliesWhen: "The receiver is committing early to attack the low serve.",
  },
  "topic-serve-return-doubles": {
    category: "service",
    learnerQuestion: "Where can I aim a doubles service return if there is a gap between the opponents?",
    appliesWhen: "The doubles receiver can put pressure on an open space.",
  },

  // Grip and racket control
  "topic-forhandgrip": {
    category: "grip",
    learnerQuestion: "How should my thumb and index finger sit in a forehand grip?",
    appliesWhen: "A player is checking the shape of the basic handshake grip.",
  },
  "topic-backhandgrip": {
    category: "grip",
    learnerQuestion: "Where should my thumb go for a backhand grip?",
    appliesWhen: "A player needs thumb support on the back bevel of the handle.",
  },
  "topic-gripchange": {
    category: "grip",
    learnerQuestion: "How should I turn the handle to switch between forehand and backhand grips?",
    appliesWhen: "A player is practising alternating strokes on opposite sides.",
  },
  "topic-grip-tension": {
    category: "grip",
    learnerQuestion: "When should I tighten my fingers for a power stroke?",
    appliesWhen: "A player is comparing grip pressure between shots and at contact.",
  },
  "topic-panhandle-grip": {
    category: "grip",
    learnerQuestion: "When can a panhandle grip suit a forehand net kill?",
    appliesWhen: "The shuttle is in front of a player with a downward forehand opportunity.",
  },
  "topic-short-grip": {
    category: "grip",
    learnerQuestion: "Where can I hold the racket for better control in a close forecourt exchange?",
    appliesWhen: "A player is adjusting grip length during quick exchanges near the net.",
  },

  // Singles tactics and placement
  "topic-singlestactics": {
    category: "singles",
    learnerQuestion: "How can I move my singles opponent between the four corners?",
    appliesWhen: "A singles opponent is recovering towards one side and leaving space.",
  },
  "topic-singles-clear-time": {
    category: "singles",
    learnerQuestion: "How can a high clear give me time to recover in singles?",
    appliesWhen: "A singles player needs time to get back towards base.",
  },
  "topic-singles-speed-variation": {
    category: "singles",
    learnerQuestion: "Why vary the pace during a singles rally?",
    appliesWhen: "A singles opponent is settling into a steady exchange.",
  },
  "topic-singles-frontback": {
    category: "singles",
    learnerQuestion: "How can I move a singles opponent from the back of the court to the front?",
    appliesWhen: "A player is combining a deep placement with a short one.",
  },

  // Repeatable practice drills
  "topic-drills": {
    category: "drills",
    learnerQuestion: "How can I use target zones to practise short and deep serves?",
    appliesWhen: "A player wants a repeatable drill for recording service accuracy.",
  },
  "topic-netdrills": {
    category: "drills",
    learnerQuestion: "How can a partner feed help me practise short net shots?",
    appliesWhen: "Two players can take turns feeding and playing a controlled net reply.",
  },
  "topic-partnermovement-drill": {
    category: "drills",
    learnerQuestion: "How can we practise moving into complementary doubles positions with a partner?",
    appliesWhen: "Two partners want to rehearse covering front and rear and swapping roles.",
  },
  "topic-rallypoints-drill": {
    category: "drills",
    learnerQuestion: "How can I score a practice rally to work on shot placement?",
    appliesWhen: "A player wants to practise moving an opponent and finding a chosen corner.",
  },
  ...Object.fromEntries(additionalTeachingCards.map(({ id, category, learnerQuestion, appliesWhen }) =>
    [id, { category, learnerQuestion, appliesWhen }])),
};
