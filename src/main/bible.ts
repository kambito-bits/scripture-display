// Loads a Bible translation from data/<id>.json and looks up verses.

import { readFileSync } from "node:fs";
import { join } from "node:path";

export interface BookData {
  osis: string; // e.g. "John"
  name: string; // e.g. "John"
  chapters: string[][]; // chapters[c - 1][v - 1] = verse text
}

export interface Translation {
  id: string;
  name: string;
  books: BookData[];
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
}

export class Bible {
  private byOsis = new Map<string, { index: number; book: BookData }>();

  constructor(public readonly translation: Translation) {
    translation.books.forEach((book, index) => this.byOsis.set(book.osis, { index, book }));
  }

  static load(dataDir: string, id: string): Bible {
    const raw = readFileSync(join(dataDir, `${id.toLowerCase()}.json`), "utf8");
    return new Bible(JSON.parse(raw) as Translation);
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
    const name = this.byOsis.get(ref.book)?.book.name ?? ref.book;
    return `${name} ${ref.chapter}:${ref.verse}`;
  }

  getVerse(ref: VerseRef): Verse | undefined {
    const text = this.byOsis.get(ref.book)?.book.chapters[ref.chapter - 1]?.[ref.verse - 1];
    if (text === undefined) return undefined;
    return { ref, label: this.label(ref), text };
  }

  /** Every verse in the passage, in order. Stops safely at the end of the Bible. */
  getPassage(passage: Passage, maxVerses = 200): Verse[] {
    const out: Verse[] = [];
    let cur: VerseRef | undefined = passage.start;
    while (cur && out.length < maxVerses) {
      const verse = this.getVerse(cur);
      if (verse) out.push(verse);
      if (cur.book === passage.end.book && cur.chapter === passage.end.chapter && cur.verse === passage.end.verse) break;
      cur = this.next(cur);
    }
    return out;
  }

  /** The verse after `ref`, crossing chapters and books. */
  next(ref: VerseRef): VerseRef | undefined {
    const entry = this.byOsis.get(ref.book);
    if (!entry) return undefined;
    if (ref.verse < this.verseCount(ref.book, ref.chapter)) return { ...ref, verse: ref.verse + 1 };
    if (ref.chapter < entry.book.chapters.length) return { book: ref.book, chapter: ref.chapter + 1, verse: 1 };
    const nextBook = this.translation.books[entry.index + 1];
    return nextBook ? { book: nextBook.osis, chapter: 1, verse: 1 } : undefined;
  }

  /** The verse before `ref`, crossing chapters and books. */
  previous(ref: VerseRef): VerseRef | undefined {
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
