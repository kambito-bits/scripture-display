// Decides what is on the TV: splits a passage into screens and moves through the Bible.

import type { Bible, Verse, VerseRef } from "./bible";

/** What the TV shows at one moment: one or more verses with one label. */
export interface Slide {
  label: string; // e.g. "John 3:17–20", for the verses on this screen
  verses: Verse[];
  screen: number; // 1 for the first screen of the passage
  screens: number;
}

export type Direction = "next" | "previous";

/** About how many letters of verse text fit on one screen and can still be read from the back of a room. */
export const SCREEN_CHARS = 600;

export class Presenter {
  /** The passage being shown, split into screens. Empty when nothing is on the TV. */
  private screens: Verse[][] = [];
  private index = 0;

  /** `getBible` is a function because the translation can change while the app runs. */
  constructor(private readonly getBible: () => Bible) {}

  /** Puts a new passage on the TV and returns its first screen. */
  show(verses: Verse[]): Slide | null {
    // Some translations leave a verse number blank. There is nothing to show for those.
    const screens = this.split(verses.filter((v) => v.text.trim()));
    if (screens.length === 0) return null;
    this.screens = screens;
    this.index = 0;
    return this.current();
  }

  /**
   * Moving by 1 goes to the next (or previous) screen of the passage, or to the single
   * verse beyond it. Moving by more shows that many verses together.
   * `from` is where to count from when nothing is on the TV.
   * Returns null, and changes nothing, when there is nowhere to go.
   */
  move(direction: Direction, count: number, from?: VerseRef): Slide | null {
    const step = direction === "next" ? 1 : -1;
    if (count === 1 && this.screens[this.index + step]) {
      this.index += step;
      return this.current();
    }

    const onScreen = this.screens[this.index];
    const edge = direction === "next" ? onScreen?.at(-1) : onScreen?.[0];
    const start = edge?.ref ?? from;
    if (!start) return null;

    const verses: Verse[] = [];
    let verse = this.neighbour(start, direction);
    while (verse && verses.length < count) {
      verses.push(verse);
      verse = this.neighbour(verse.ref, direction);
    }
    if (direction === "previous") verses.reverse(); // back into reading order
    return this.show(verses);
  }

  /**
   * Swaps every verse of the passage for the one `find` gives back, staying at the same place.
   * If any verse has none, changes nothing and returns the reason.
   */
  translate(find: (verse: Verse) => { verse?: Verse; reason?: string }): string | undefined {
    const place = this.screens[this.index]?.[0];
    if (!place) return undefined;
    const verses: Verse[] = [];
    for (const old of this.screens.flat()) {
      const { verse, reason } = find(old);
      if (!verse) return reason ?? `${old.label} is not there`;
      verses.push(verse);
    }
    this.show(verses);
    // The new wording can be longer or shorter, so the verse may now be on another screen.
    this.index = Math.max(0, this.screens.findIndex((s) => s.some((v) => sameRef(v.ref, place.ref))));
    return undefined;
  }

  clear(): void {
    this.screens = [];
    this.index = 0;
  }

  current(): Slide | null {
    const verses = this.screens[this.index];
    if (!verses) return null;
    return { label: rangeLabel(verses), verses, screen: this.index + 1, screens: this.screens.length };
  }

  /** The nearest verse with text after (or before) `ref`, crossing chapters and books. */
  private neighbour(ref: VerseRef, direction: Direction): Verse | undefined {
    const bible = this.getBible();
    let cur = bible[direction](ref);
    while (cur) {
      const verse = bible.getVerse(cur);
      if (verse?.text.trim()) return verse;
      cur = bible[direction](cur);
    }
    return undefined;
  }

  /** Fills each screen with whole verses, up to SCREEN_CHARS. A longer verse gets its own screen. */
  private split(verses: Verse[]): Verse[][] {
    const screens: Verse[][] = [];
    let length = 0;
    for (const verse of verses) {
      const screen = screens.at(-1);
      // Verses with a gap between them are kept apart, or the label would claim the ones in between.
      const follows = screen && sameRef(this.neighbour(screen.at(-1)!.ref, "next")?.ref, verse.ref);
      if (follows && length + verse.text.length <= SCREEN_CHARS) {
        screen.push(verse);
        length += verse.text.length;
      } else {
        screens.push([verse]);
        length = verse.text.length;
      }
    }
    return screens;
  }
}

function sameRef(a: VerseRef | undefined, b: VerseRef): boolean {
  return a?.book === b.book && a.chapter === b.chapter && a.verse === b.verse;
}

/** "John 3:16", "John 3:17–20", "John 3:36–4:2" or "Malachi 4:6 – Matthew 1:2". */
function rangeLabel(verses: Verse[]): string {
  const first = verses[0];
  const last = verses[verses.length - 1];
  if (sameRef(first.ref, last.ref)) return first.label;
  if (first.ref.book !== last.ref.book) return `${first.label} – ${last.label}`;
  if (first.ref.chapter !== last.ref.chapter) return `${first.label}–${last.ref.chapter}:${last.ref.verse}`;
  return `${first.label}–${last.ref.verse}`;
}
