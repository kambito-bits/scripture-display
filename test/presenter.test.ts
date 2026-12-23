// Tests for what goes on the TV: grouping verses into screens and moving by N.
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { Bible, sameVerseIn, VerseRef } from "../src/main/bible";
import { Presenter, SCREEN_CHARS, Slide } from "../src/main/presenter";

const kjv = Bible.load(join(__dirname, "..", "..", "data"), "KJV");

const ref = (book: string, chapter: number, verse: number): VerseRef => ({ book, chapter, verse });

/** The verses from `start` to `end`, as the search would list them. */
const passage = (start: VerseRef, end: VerseRef = start) => kjv.getPassage({ start, end });

/** A presenter with `start` to `end` already on the TV. */
function showing(start: VerseRef, end: VerseRef = start): Presenter {
  const p = new Presenter(() => kjv);
  p.show(passage(start, end));
  return p;
}

const summary = (s: Slide | null) => s && [s.label, s.screen, s.screens];

/** A small made-up Bible with one book, one chapter, and verses of the given texts. */
function tinyBible(texts: string[]): Bible {
  return new Bible({ id: "T", name: "Tiny", books: [{ osis: "Gen", name: "Genesis", chapters: [texts] }] });
}

test("next four verses after John 3:16 go up together", () => {
  const p = showing(ref("John", 3, 16));
  const slide = p.move("next", 4);
  assert.deepEqual(summary(slide), ["John 3:17–20", 1, 1]);
  assert.deepEqual(slide?.verses.map((v) => v.ref.verse), [17, 18, 19, 20]);
  assert.deepEqual(p.current(), slide);
});

test("labels cover one verse, a range, two chapters and two books", () => {
  const label = (a: VerseRef, b?: VerseRef) => new Presenter(() => kjv).show(passage(a, b))?.label;
  assert.equal(label(ref("John", 3, 16)), "John 3:16");
  assert.equal(label(ref("John", 3, 17), ref("John", 3, 20)), "John 3:17–20");
  assert.equal(label(ref("John", 3, 36), ref("John", 4, 2)), "John 3:36–4:2");
  assert.equal(label(ref("Mal", 4, 6), ref("Matt", 1, 2)), "Malachi 4:6 – Matthew 1:2");
});

test("ten verses are split over screens that each stay readable, with none lost", () => {
  const p = showing(ref("John", 3, 16));
  let slide = p.move("next", 10)!;
  assert.ok(slide.screens === 2 || slide.screens === 3, `${slide.screens} screens`);

  const seen: number[] = [];
  for (let screen = 1; screen <= slide.screens; screen++) {
    assert.equal(slide.screen, screen);
    assert.ok(slide.verses.reduce((n, v) => n + v.text.length, 0) <= SCREEN_CHARS);
    seen.push(...slide.verses.map((v) => v.ref.verse));
    if (screen < slide.screens) slide = p.move("next", 1)!;
  }
  assert.deepEqual(seen, [17, 18, 19, 20, 21, 22, 23, 24, 25, 26]);
});

test("a screen fills up exactly to the limit, and a very long verse gets its own", () => {
  const half = "x".repeat(SCREEN_CHARS / 2);
  const bible = tinyBible([half, half, "y", "z".repeat(SCREEN_CHARS + 50), "w"]);
  const p = new Presenter(() => bible);
  const labels = [p.show(bible.getPassage({ start: ref("Gen", 1, 1), end: ref("Gen", 1, 5) }))?.label];
  while (p.current()!.screen < p.current()!.screens) labels.push(p.move("next", 1)?.label);
  assert.deepEqual(labels, ["Genesis 1:1–2", "Genesis 1:3", "Genesis 1:4", "Genesis 1:5"]);
});

test("moving by one goes through the screens, then on to single verses", () => {
  const p = showing(ref("John", 3, 17), ref("John", 3, 26));
  const first = p.current()!;
  for (let i = 1; i < first.screens; i++) p.move("next", 1);
  assert.equal(p.current()?.screen, first.screens);
  assert.deepEqual(summary(p.move("next", 1)), ["John 3:27", 1, 1]);
  assert.deepEqual(summary(p.move("previous", 1)), ["John 3:26", 1, 1]);
});

test("moving back by one returns to the screen before, then to single verses", () => {
  const p = showing(ref("John", 3, 17), ref("John", 3, 26));
  const first = p.current();
  p.move("next", 1);
  assert.deepEqual(p.move("previous", 1), first);
  assert.deepEqual(summary(p.move("previous", 1)), ["John 3:16", 1, 1]);
});

test("moving by several counts from the screen showing now, not from the whole passage", () => {
  const p = showing(ref("John", 3, 17), ref("John", 3, 26));
  const last = p.current()!.verses.at(-1)!.ref.verse;
  assert.equal(p.move("next", 2)?.label, `John 3:${last + 1}–${last + 2}`);
});

test("previous several are in reading order", () => {
  const slide = showing(ref("John", 3, 16)).move("previous", 3);
  assert.deepEqual(slide?.verses.map((v) => v.label), ["John 3:13", "John 3:14", "John 3:15"]);
});

test("moving crosses chapters and books", () => {
  assert.equal(showing(ref("John", 3, 35)).move("next", 3)?.label, "John 3:36–4:2");
  assert.equal(showing(ref("Mal", 4, 5)).move("next", 3)?.label, "Malachi 4:6 – Matthew 1:2");
  assert.equal(showing(ref("Matt", 1, 2)).move("previous", 2)?.label, "Malachi 4:6 – Matthew 1:1");
  assert.equal(showing(ref("John", 3, 36)).move("next", 1)?.label, "John 4:1");
});

test("near the ends of the Bible it shows what is left, and otherwise leaves the TV alone", () => {
  const end = showing(ref("Rev", 22, 19));
  assert.equal(end.move("next", 10)?.label, "Revelation 22:20–21");
  const last = end.current();
  assert.equal(end.move("next", 1), null);
  assert.equal(end.move("next", 4), null);
  assert.deepEqual(end.current(), last);

  const start = showing(ref("Gen", 1, 3));
  assert.equal(start.move("previous", 5)?.label, "Genesis 1:1–2");
  assert.equal(start.move("previous", 1), null);
  assert.equal(start.current()?.label, "Genesis 1:1–2");
});

test("with nothing on the TV it counts from the selected verse", () => {
  const p = new Presenter(() => kjv);
  assert.equal(p.move("next", 1), null);
  assert.equal(p.move("next", 4), null);
  assert.equal(p.current(), null);
  assert.equal(p.move("next", 4, ref("John", 3, 16))?.label, "John 3:17–20");
  // Now something is showing, so the selected verse no longer matters.
  assert.equal(p.move("next", 1, ref("Gen", 1, 1))?.label, "John 3:21");
});

test("after clear nothing is live", () => {
  const p = showing(ref("John", 3, 17), ref("John", 3, 26));
  p.clear();
  assert.equal(p.current(), null);
  assert.equal(p.move("next", 1), null);
  assert.equal(p.move("previous", 1, ref("John", 3, 16))?.label, "John 3:15");
});

test("showing no verses leaves the TV alone", () => {
  const p = showing(ref("John", 3, 16));
  assert.equal(p.show([]), null);
  assert.equal(p.current()?.label, "John 3:16");
});

test("verses that do not follow each other get separate screens, so the label is true", () => {
  const p = new Presenter(() => kjv);
  const slide = p.show([...passage(ref("John", 3, 16)), ...passage(ref("Rom", 8, 28), ref("Rom", 8, 29))]);
  assert.deepEqual(summary(slide), ["John 3:16", 1, 2]);
  assert.deepEqual(summary(p.move("next", 1)), ["Romans 8:28–29", 2, 2]);
});

test("verse numbers that a translation leaves blank are skipped", () => {
  const bible = tinyBible(["one", "", "three", "four"]);
  const p = new Presenter(() => bible);
  p.show([bible.getVerse(ref("Gen", 1, 1))!]);
  assert.equal(p.move("next", 1)?.label, "Genesis 1:3");
  assert.equal(p.move("previous", 1)?.label, "Genesis 1:1");
  const all = p.show(bible.getPassage({ start: ref("Gen", 1, 1), end: ref("Gen", 1, 4) }));
  assert.deepEqual(all?.verses.map((v) => v.ref.verse), [1, 3, 4]);
});

test("moving uses the translation chosen now", () => {
  let bible = tinyBible(["old one", "old two"]);
  const p = new Presenter(() => bible);
  p.show([bible.getVerse(ref("Gen", 1, 1))!]);
  bible = tinyBible(["new one", "new two"]);
  assert.equal(p.move("next", 1)?.verses[0].text, "new two");
});

test("switching Bible keeps the place in a long passage", () => {
  const web = Bible.load(join(__dirname, "..", "..", "data"), "WEB");
  const p = showing(ref("John", 3, 16));
  p.move("next", 10);
  const before = p.move("next", 1)!;
  assert.equal(p.translate((v) => sameVerseIn(v, kjv, web)), undefined);
  const after = p.current()!;
  assert.ok(after.verses.some((v) => v.label === before.verses[0].label));
  assert.ok(after.verses.every((v) => v.translation === "WEB"));
  assert.ok(after.screens > 1);
});

test("the TV is left alone when the new Bible does not have every verse", () => {
  const p = showing(ref("John", 3, 16), ref("John", 3, 18));
  const before = p.current();
  const reason = p.translate((v) => (v.ref.verse === 17 ? { reason: "Not there" } : { verse: v }));
  assert.equal(reason, "Not there");
  assert.deepEqual(p.current(), before);
});
