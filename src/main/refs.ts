// Finds Bible references in typed or spoken text.
//
// Speech recognisers write numbers as words ("John three sixteen"), so we first
// turn number words into digits, then hand the text to the open-source
// Bible Passage Reference Parser (MIT licence, openbibleinfo).

import type { Bible, Passage, VerseRef } from "./bible";
import { BOOK_NAMES } from "./books";

// The parser ships a CommonJS build for English.
const { bcv_parser } = require("bible-passage-reference-parser/cjs/en_bcv_parser.js") as {
  bcv_parser: new () => BcvParser;
};

interface BcvParser {
  set_options(options: Record<string, unknown>): void;
  parse(text: string): { osis_and_indices(): { osis: string; indices: [number, number] }[] };
}

export interface FoundReference {
  /** The words in the (normalised) text that matched, e.g. "John 3:16". */
  matched: string;
  /** One entry per separate passage, e.g. "John 3:16, 18" gives two. */
  passages: Passage[];
}

const UNITS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
};
const TEENS: Record<string, number> = {
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

/**
 * Turns runs of number words into digits.
 * "three sixteen" -> "3 16", "twenty eight" -> "28", "one hundred and nineteen" -> "119".
 */
export function wordsToNumbers(text: string): string {
  const tokens = text.replace(/([a-z])-([a-z])/gi, "$1 $2").split(/\s+/).filter(Boolean);
  const out: string[] = [];
  // The number being built: hundreds part, tens part, units part.
  let cur: { value: number; hasTens: boolean; hasUnits: boolean; hasHundred: boolean } | null = null;

  const flush = () => {
    if (cur) out.push(String(cur.value));
    cur = null;
  };

  for (let i = 0; i < tokens.length; i++) {
    const raw = tokens[i];
    const word = raw.toLowerCase().replace(/[^a-z]/g, "");
    const trailing = raw.match(/[^a-zA-Z0-9]+$/)?.[0] ?? "";

    if (word in UNITS) {
      const n = UNITS[word];
      if (cur && cur.hasTens && !cur.hasUnits && cur.value % 10 === 0) {
        cur.value += n;
        cur.hasUnits = true;
      } else if (cur && cur.hasHundred && !cur.hasTens && !cur.hasUnits) {
        cur.value += n;
        cur.hasUnits = true;
      } else {
        flush();
        cur = { value: n, hasTens: false, hasUnits: true, hasHundred: false };
      }
    } else if (word in TEENS) {
      const n = TEENS[word];
      if (cur && cur.hasHundred && !cur.hasTens && !cur.hasUnits) {
        cur.value += n;
        cur.hasTens = cur.hasUnits = true;
      } else {
        flush();
        cur = { value: n, hasTens: true, hasUnits: true, hasHundred: false };
      }
    } else if (word in TENS) {
      const n = TENS[word];
      if (cur && cur.hasHundred && !cur.hasTens && !cur.hasUnits) {
        cur.value += n;
        cur.hasTens = true;
      } else {
        flush();
        cur = { value: n, hasTens: true, hasUnits: false, hasHundred: false };
      }
    } else if (word === "hundred" && cur && !cur.hasHundred && cur.value < 10) {
      cur.value *= 100;
      cur.hasHundred = true;
      cur.hasTens = cur.hasUnits = false;
    } else if (word === "and" && cur && cur.hasHundred && !cur.hasTens && !cur.hasUnits) {
      // "one hundred and nineteen": keep building the number.
      continue;
    } else {
      flush();
      out.push(raw);
      continue;
    }

    if (trailing) {
      // Punctuation such as "sixteen," ends the number.
      const value: number = (cur as { value: number } | null)?.value ?? 0;
      out.push(String(value) + trailing);
      cur = null;
    }
  }
  flush();
  return out.join(" ");
}

/**
 * Cleans up speech so the parser can read it:
 * - number words to digits
 * - "first/second/third John" to "1/2/3 John"
 * - "chapter 3 verse 16" to "3:16", "verses 16 to 18" to "16-18"
 */
export function normalizeSpeech(text: string): string {
  let t = text.replace(/\b(first|1st)\s+(?=[a-z])/gi, "1 ");
  t = t.replace(/\b(second|2nd)\s+(?=[a-z])/gi, "2 ");
  t = t.replace(/\b(third|3rd)\s+(?=[a-z])/gi, "3 ");
  t = wordsToNumbers(t);
  t = t.replace(/\bchapter\s+(\d+)/gi, "$1");
  t = t.replace(/(\d+)[,\s]+(?:verses?|v\.?)\s+(\d+)/gi, "$1:$2");
  t = t.replace(/(\d+)\s+(?:to|through|thru|until)\s+(\d+)/gi, "$1-$2");
  return t.replace(/\s+/g, " ").trim();
}

// Short words that the parser can mistake for book abbreviations in normal speech
// ("is 2" -> Isaiah 2). A match must start with a real book word, not one of these.
const FALSE_BOOK_STARTS = new Set(["is", "am", "ex", "so", "ge", "le", "nu", "de", "jo", "ru", "ne", "es", "ps", "pr", "ec", "da", "ho", "ob", "mi", "na", "ha", "ma", "lu", "ac", "ro", "ga", "ep", "ph", "co", "ti", "he", "ja", "pe", "re"]);

let parser: BcvParser | undefined;
function getParser(bible: Bible): BcvParser {
  if (!parser) {
    parser = new bcv_parser();
    parser.set_options({ osis_compaction_strategy: "bcv", consecutive_combination_strategy: "separate" });
    // Only check the book here. toRef checks chapters and verses against the chosen Bible itself.
    parser.set_options({ passage_existence_strategy: "b" });
  }
  // Tells the parser which verse numbers exist, as Psalms are numbered differently in some Bibles.
  parser.set_options({ versification_system: bible.translation.psalms ?? "default" });
  return parser;
}

/** Every reference in `text`, whether or not `bible` has it. `parts` are codes like "John.3.16". */
function parseReferences(text: string, bible: Bible): { matched: string; parts: string[] }[] {
  const normalized = normalizeSpeech(text);
  const results: { matched: string; parts: string[] }[] = [];

  for (const hit of getParser(bible).parse(normalized).osis_and_indices()) {
    const matched = normalized.slice(hit.indices[0], hit.indices[1]);
    const firstWord = matched.match(/[a-z]+/i)?.[0]?.toLowerCase() ?? "";
    if (FALSE_BOOK_STARTS.has(firstWord) && !/^\d/.test(matched)) continue;
    results.push({ matched, parts: hit.osis.split(",") });
  }
  return results;
}

/** Finds every Bible reference in `text`, checked against the verses that exist in `bible`. */
export function findReferences(text: string, bible: Bible): FoundReference[] {
  return parseReferences(text, bible)
    .map(({ matched, parts }) => ({
      matched,
      passages: parts.map((part) => toPassage(part, bible)).filter((p): p is Passage => p !== undefined),
    }))
    .filter((found) => found.passages.length > 0);
}

/**
 * Names what `text` refers to that `bible` does not have: a whole book ("Genesis" in a
 * New Testament), or a verse the translation leaves out ("Matthew 17:21").
 */
export function findMissing(text: string, bible: Bible): string[] {
  const missing = new Set<string>();
  for (const part of parseReferences(text, bible).flatMap((found) => found.parts)) {
    if (toPassage(part, bible)) continue;
    const [book, chapter, verse] = part.split("-")[0].split(".");
    const name = BOOK_NAMES[book] ?? book;
    if (!bible.hasBook(book) || !chapter) missing.add(name);
    else missing.add(`${name} ${chapter}${verse && !part.includes("-") ? `:${verse}` : ""}`);
  }
  return [...missing];
}

/** "John.3.16", "John.3", "Gen.1.1-Gen.1.3" or "Gen.1-Gen.2" -> Passage, if `bible` has any of it */
function toPassage(osis: string, bible: Bible): Passage | undefined {
  const [a, b] = osis.split("-");
  const start = toRef(a, bible, "start");
  const end = toRef(b ?? a, bible, "end");
  if (!start || !end) return undefined;
  const passage = { start, end };
  return bible.getPassage(passage, 1).length ? passage : undefined;
}

function toRef(osis: string, bible: Bible, side: "start" | "end"): VerseRef | undefined {
  const [book, c, v] = osis.split(".");
  if (!bible.hasBook(book)) return undefined;
  const chapter = c ? Number(c) : side === "start" ? 1 : bible.chapterCount(book);
  const lastVerse = bible.verseCount(book, chapter);
  if (lastVerse === 0) return undefined;
  // Some Bibles end a chapter sooner. Showing its last verse instead would be the wrong scripture.
  if (side === "start" && Number(v) > lastVerse) return undefined;
  const verse = v ? Math.min(Number(v), lastVerse) : side === "start" ? 1 : lastVerse;
  return { book, chapter, verse };
}
