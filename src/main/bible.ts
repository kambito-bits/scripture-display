// Loads Bible translations and looks up verses.
//
// data/kjv.json                  the King James Version
// data/bibles/index.json         the list of translations to choose from
// data/bibles/<id>.json.gz       every other translation (same shape as kjv.json, compressed)

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { BOOK_NAMES } from "./books";

export interface BookData {
  osis: string; // e.g. "John"
  name: string; // e.g. "John"
  chapters: string[][]; // chapters[c - 1][v - 1] = verse text, "" if the translation leaves it out
}

export interface Translation {
  id: string;
  name: string;
  books: BookData[];
  /** Set when Psalms are numbered like the Latin Vulgate (its Psalm 22 is Psalm 23 in the KJV). */
  psalms?: "vulgate";
}

/** One entry in data/bibles/index.json. */
export interface TranslationInfo {
  id: string;
  name: string;
  group: "modern" | "classic";
  scope: "full" | "nt" | "ot" | "partial";
  licence: string;
  credit: string;
  source: string;
  note?: string;
  psalms?: "vulgate";
}

const KJV_INFO: TranslationInfo = {
  id: "KJV",
  name: "King James Version",
  group: "classic",
  scope: "full",
  licence: "",
  credit: "",
  source: "",
};

/** The translations to choose from. Just the KJV if the list cannot be read. */
export function listTranslations(dataDir: string): TranslationInfo[] {
  try {
    return JSON.parse(readFileSync(join(dataDir, "bibles", "index.json"), "utf8")) as TranslationInfo[];
  } catch {
    return [KJV_INFO];
  }
}

/** A single verse position. Chapter and verse numbers start at 1. */
export interface VerseRef {
  book: string; // OSIS code
  chapter: number;
  verse: number;
}

/** A passage from `start` to `end` (inclusive). */
export interface Passage {
  start: VerseRef;
  end: VerseRef;
}

export interface Verse {
  ref: VerseRef;
  label: string; // e.g. "John 3:16"
  text: string;
  translation: string; // the translation's id, e.g. "KJV"
}

export class Bible {
  private byOsis = new Map<string, { index: number; book: BookData }>();

  constructor(public readonly translation: Translation) {
    translation.books.forEach((book, index) => this.byOsis.set(book.osis, { index, book }));
  }

  static load(dataDir: string, id: string): Bible {
    const plain = join(dataDir, `${id.toLowerCase()}.json`);
    const raw = existsSync(plain)
      ? readFileSync(plain)
      : gunzipSync(readFileSync(join(dataDir, "bibles", `${id.toLowerCase()}.json.gz`)));
    const translation = JSON.parse(raw.toString("utf8")) as Translation;
    const psalms = listTranslations(dataDir).find((t) => t.id === id)?.psalms;
    return new Bible({ ...translation, psalms });
  }

  /** Loads the saved translation, or the KJV if that one is unknown or damaged. */
  static loadOrKjv(dataDir: string, id: string): Bible {
    try {
      if (listTranslations(dataDir).some((t) => t.id === id)) return Bible.load(dataDir, id);
    } catch {
      // The file is missing or damaged: use the KJV.
    }
    return Bible.load(dataDir, "KJV");
  }

  hasBook(osis: string): boolean {
    return this.byOsis.has(osis);
  }

  chapterCount(osis: string): number {
    return this.byOsis.get(osis)?.book.chapters.length ?? 0;
  }

  verseCount(osis: string, chapter: number): number {
    return this.byOsis.get(osis)?.book.chapters[chapter - 1]?.length ?? 0;
  }

  label(ref: VerseRef): string {
    const name = this.byOsis.get(ref.book)?.book.name ?? BOOK_NAMES[ref.book] ?? ref.book;
    return `${name} ${ref.chapter}:${ref.verse}`;
  }

  /** The verse, or undefined if this translation does not have it. */
  getVerse(ref: VerseRef): Verse | undefined {
    const text = this.byOsis.get(ref.book)?.book.chapters[ref.chapter - 1]?.[ref.verse - 1];
    if (!text) return undefined;
    return { ref, label: this.label(ref), text, translation: this.translation.id };
  }

  /** Every verse in the passage, in order. Stops safely at the end of the Bible. */
  getPassage(passage: Passage, maxVerses = 200): Verse[] {
    const out: Verse[] = [];
    let cur: VerseRef | undefined = passage.start;
    while (cur && out.length < maxVerses && !this.isAfter(cur, passage.end)) {
      const verse = this.getVerse(cur);
      if (verse) out.push(verse);
      cur = this.next(cur);
    }
    return out;
  }

  /** True when `a` comes later in the Bible than `b`. */
  private isAfter(a: VerseRef, b: VerseRef): boolean {
    const bookGap = (this.byOsis.get(a.book)?.index ?? 0) - (this.byOsis.get(b.book)?.index ?? 0);
    return (bookGap || a.chapter - b.chapter || a.verse - b.verse) > 0;
  }

  /** The verse after `ref`, crossing chapters and books and skipping left-out verses. */
  next(ref: VerseRef): VerseRef | undefined {
    return this.skipLeftOut(ref, (r) => this.positionAfter(r));
  }

  /** The verse before `ref`, crossing chapters and books and skipping left-out verses. */
  previous(ref: VerseRef): VerseRef | undefined {
    return this.skipLeftOut(ref, (r) => this.positionBefore(r));
  }

  private skipLeftOut(ref: VerseRef, move: (r: VerseRef) => VerseRef | undefined): VerseRef | undefined {
    let cur = move(ref);
    while (cur && !this.getVerse(cur)) cur = move(cur);
    return cur;
  }

  private positionAfter(ref: VerseRef): VerseRef | undefined {
    const entry = this.byOsis.get(ref.book);
    if (!entry) return undefined;
    if (ref.verse < this.verseCount(ref.book, ref.chapter)) return { ...ref, verse: ref.verse + 1 };
    if (ref.chapter < entry.book.chapters.length) return { book: ref.book, chapter: ref.chapter + 1, verse: 1 };
    const nextBook = this.translation.books[entry.index + 1];
    return nextBook ? { book: nextBook.osis, chapter: 1, verse: 1 } : undefined;
  }

  private positionBefore(ref: VerseRef): VerseRef | undefined {
    const entry = this.byOsis.get(ref.book);
    if (!entry) return undefined;
    if (ref.verse > 1) return { ...ref, verse: ref.verse - 1 };
    if (ref.chapter > 1) {
      const chapter = ref.chapter - 1;
      return { book: ref.book, chapter, verse: this.verseCount(ref.book, chapter) };
    }
    const prevBook = this.translation.books[entry.index - 1];
    if (!prevBook) return undefined;
    const chapter = prevBook.chapters.length;
    return { book: prevBook.osis, chapter, verse: prevBook.chapters[chapter - 1].length };
  }
}

/** "the World English Bible", but "Young's Literal Translation" and "The Emphasised Bible" as they are. */
function withThe(name: string): string {
  return /^(the|a)\s|^\S+['\u2019]s\s/i.test(name) ? name : `the ${name}`;
}

/** What to tell the operator when a book or verse is not in the chosen translation. */
export function notInMessage(what: string, bible: Bible): string {
  return `${what} is not in ${withThe(bible.translation.name)}`;
}

/**
 * Finds `verse`, which came from the Bible `from`, again in the Bible `to`. Gives a reason
 * instead when the same number could be different words in the new Bible.
 */
export function sameVerseIn(verse: Verse, from: Bible, to: Bible): { verse?: Verse; reason?: string } {
  const { book, chapter } = verse.ref;
  const name = withThe(to.translation.name).replace(/^t/, "T");
  if (book === "Ps" && from.translation.psalms !== to.translation.psalms) {
    return { reason: `${name} numbers the Psalms differently` };
  }
  const found = to.getVerse(verse.ref);
  if (!found) return { reason: notInMessage(verse.label, to) };
  if (from.verseCount(book, chapter) !== to.verseCount(book, chapter)) {
    return { reason: `${name} numbers the verses of ${verse.label.replace(/:\d+$/, "")} differently` };
  }
  return { verse: found };
}
