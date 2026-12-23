// Turns "next verse", "go to the next four verses" or "go back two verses" into a command.
//
// The microphone runs during a live sermon and a command changes the TV at once,
// so when a phrase is doubtful we ignore it. "Go to the next four verses" is an
// instruction; "in the next verse Paul says" is just preaching.
//
// A phrase is read in three parts: the words before "next", how many verses,
// and the words after.

import { wordsToNumbers } from "./refs";

export interface MoveCommand {
  direction: "next" | "previous";
  count: number;
}

const MAX_COUNT = 200;

// Each pattern below matches whole words followed by a space, so they can be joined up.

/** Asking for something. Can also start an instruction mid-sentence. */
const ASK = "(?:lets|let us|(?:can|could|shall|would|will) (?:we|you)) ";
const INVITE = `(?:${ASK}|please )`;
/** Small words allowed between "let's" and "go". */
const SOFTENER = "(?:just|now|please|all|also|quickly|then|church) ";
/** Words that mean nothing on their own before a command. */
const FILLER =
  `(?:${ASK}|${SOFTENER}|(?:okay|ok|so|and|well|we will|alright|all right|um|uh|er|yes|yeah|amen|everyone|everybody|thanks|thank you) ` +
  "|(?:we are|were|i am|im) (?:going to|gonna) |(?:i want|id like) (?:us to|you to|to) )";
const VERB =
  "(?:(?:go|move|turn|jump|skip|come|carry|continue|flip|scroll) (?:(?:on|over|back|down|along|ahead|forward) )?(?:to )?" +
  "|(?:look|have a look) (?:(?:at|to) )?" +
  "|(?:show|give|take|bring|put up|bring up|pull up|display|get|have|see|do) (?:(?:me|us|them|everyone) )?(?:to )?" +
  "|read (?:(?:on|out|over|through|together) )?(?:to )?)";
/** One action, or two as in "go ahead and read". */
const ACTION = `${VERB}(?:(?:and )?${VERB})?`;
const THE = "(?:(?:the|these|those) )?";

const STARTS_WITH_FILLER = new RegExp(`^(?:${FILLER})*${THE}$`);
const STARTS_WITH_ACTION = new RegExp(`^(?:${FILLER})*${ACTION}${THE}$`);
const ENDS_WITH_INVITE = new RegExp(`(?:^| )${INVITE}(?:${SOFTENER})*$`);
const ENDS_WITH_INVITED_ACTION = new RegExp(`(?:^| )${INVITE}(?:${SOFTENER})*${ACTION}${THE}$`);
/** "How can we...", "don't let us...": not an invitation after all. */
const NOT_INVITED = /(?:^| )(?:how|why|what|when|where|who|if|not|never|dont|doesnt|didnt|wont|to) $/;

const DIRECTION =
  /\b(?:next|following|previous|(?:(?:go|move|step|jump|skip|scroll|turn|(?:take|bring) (?:us|me)) )?back)(?= |$)/g;

const ONLY_FILLER_AFTER =
  /^(?:(?:please|now|then|there|thanks|thank you|okay|ok|church|everyone|everybody|together|amen|for (?:me|us))(?: |$))*$/;

/** "Next week", "in a moment": the speaker does not mean right now. */
const LATER = "(?:later|soon|tomorrow|tonight|in a (?:minute|moment|second|bit)|(?:on |next |this )?(?:sunday|week))";
const LATER_BEFORE = new RegExp(`(?:^| )${LATER} (?:${FILLER})*$`);
const NOT_THIS_AFTER = new RegExp(`^(?:${LATER}(?: |$)|but first |(?:of|in) (?:the|this|that|our) (?:song|hymn|chorus))`);

/** How speech recognisers mishear a number just before "verses". */
const MISHEARD: Record<string, number> = { for: 4, fore: 4, to: 2, too: 2, won: 1, ate: 8 };

/** Reads typed or spoken text as a command to move forward or back, or undefined if it is not one. */
export function parseCommand(text: string): MoveCommand | undefined {
  const words = tidy(text);
  for (const hit of words.matchAll(DIRECTION)) {
    const before = words.slice(0, hit.index);
    const after = words.slice(hit.index + hit[0].length).trimStart();
    const count = readCount(hit[0], before, after);
    if (count) {
      const direction = hit[0] === "next" || hit[0] === "following" ? "next" : "previous";
      return { direction, count: Math.min(count, MAX_COUNT) };
    }
  }
  return undefined;
}

/** Lower case, no punctuation, and numbers as digits. */
function tidy(text: string): string {
  const plain = text
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    // "next hundred verses" means one hundred.
    .replace(/\b(next|following|previous|back) (?:a )?hundred\b/g, "$1 one hundred");
  return wordsToNumbers(plain);
}

/** How many verses to move, or undefined (or 0) if these words are not a command. */
function readCount(direction: string, before: string, after: string): number | undefined {
  const isBack = direction.endsWith("back");
  const found = readVerses(after, isBack);

  // "Go back" is an action by itself; "next" needs one before it, as in "go to the next".
  const fillerOnly = STARTS_WITH_FILLER.test(before);
  const action = isBack ? direction !== "back" && fillerOnly : STARTS_WITH_ACTION.test(before);

  if (found) {
    const { count, rest, misheard } = found;
    if (ONLY_FILLER_AFTER.test(rest) && fillerOnly) return count;
    if (!action && !isInvited(before, isBack && direction !== "back")) return undefined;
    // "Let's look next for verses about..." is not "the next four verses".
    if (misheard && !/(?:the|these|those) $/.test(before)) return undefined;
    return NOT_THIS_AFTER.test(rest) ? undefined : count;
  }

  // "Next four", with no "verses": nothing else may be said.
  const number = after.match(/^(\d+)(?: |$)/);
  if (number && ONLY_FILLER_AFTER.test(after.slice(number[0].length))) {
    const count = Number(number[1]);
    // "Let's move on to the next one" could be the next point in the sermon.
    return (fillerOnly && direction !== "back") || (action && count > 1) ? count : undefined;
  }

  // "Next", "previous" or "go back" on its own.
  const canStandAlone = ["next", "previous", "go back"].includes(direction);
  return canStandAlone && fillerOnly && ONLY_FILLER_AFTER.test(after) ? 1 : undefined;
}

/** True for "...and now let's go to the", where the instruction comes mid-sentence. */
function isInvited(before: string, isGoBack: boolean): boolean {
  const invite = before.match(isGoBack ? ENDS_WITH_INVITE : ENDS_WITH_INVITED_ACTION);
  if (!invite) return false;
  const upToInvite = before.slice(0, invite.index! + (invite[0].startsWith(" ") ? 1 : 0));
  return !NOT_INVITED.test(upToInvite) && !LATER_BEFORE.test(upToInvite);
}

/** Reads "4 verses", "couple of verses" or "verse", and gives back the words that follow. */
function readVerses(after: string, isBack: boolean): { count: number; rest: string; misheard: boolean } | undefined {
  const m = after.match(
    /^(?:(\d+)(?: or (\d+))? |((?:a )?couple(?: of)?) |((?:a )?few) |(for|fore|to|too|won|ate) |(?:a|another) )?(verses?|versus|vs)(?: |$)/,
  );
  if (!m) return undefined;
  const [all, number, orNumber, couple, few, misheardWord] = m;
  let rest = after.slice(all.length);

  // "Go back to verse..." names a place, so "to" and "for" are not numbers there.
  const misheard = misheardWord === "to" || misheardWord === "for";
  if (misheard && isBack) return undefined;
  // "Next verse 16" is a verse number.
  if (!number && /^\d/.test(rest)) return undefined;

  const count = number ? Number(orNumber ?? number) : couple ? 2 : few ? 3 : misheardWord ? MISHEARD[misheardWord] : 1;
  // "Next four verse is" is "next four verses" misheard.
  if (count > 1) rest = rest.replace(/^is(?: |$)/, "");
  return { count, rest, misheard };
}
