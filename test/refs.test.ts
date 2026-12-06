// Tests for finding Bible references in speech. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { Bible } from "../src/main/bible";
import { findReferences, normalizeSpeech, wordsToNumbers } from "../src/main/refs";

const bible = Bible.load(join(__dirname, "..", "..", "data"), "KJV");

/** The first verse label found in `text`, or undefined. */
function first(text: string): string | undefined {
  const found = findReferences(text, bible)[0];
  return found ? bible.label(found.passages[0].start) : undefined;
}

function labels(text: string): string[] {
  return findReferences(text, bible).flatMap((f) => f.passages.flatMap((p) => bible.getPassage(p).map((v) => v.label)));
}

test("number words become digits", () => {
  assert.equal(wordsToNumbers("three sixteen"), "3 16");
  assert.equal(wordsToNumbers("twenty eight"), "28");
  assert.equal(wordsToNumbers("twenty-eight"), "28");
  assert.equal(wordsToNumbers("one hundred and nineteen"), "119");
  assert.equal(wordsToNumbers("one hundred nineteen verse one hundred five"), "119 verse 105");
  assert.equal(wordsToNumbers("eight twenty eight"), "8 28");
  assert.equal(wordsToNumbers("thirteen, four"), "13, 4");
});

test("speech is cleaned up for the parser", () => {
  assert.equal(normalizeSpeech("first Corinthians thirteen four"), "1 Corinthians 13 4");
  assert.equal(normalizeSpeech("Romans chapter eight verse twenty eight"), "Romans 8:28");
  assert.equal(normalizeSpeech("John 3 verses 16 to 18"), "John 3:16-18");
});

test("finds spoken references", () => {
  const cases: [string, string][] = [
    ["turn with me to John three sixteen", "John 3:16"],
    ["Romans chapter eight verse twenty eight", "Romans 8:28"],
    ["Romans eight twenty-eight", "Romans 8:28"],
    ["first Corinthians thirteen four", "1 Corinthians 13:4"],
    ["second Timothy three sixteen", "2 Timothy 3:16"],
    ["third John verse two", "3 John 1:2"],
    ["Habakkuk two four", "Habakkuk 2:4"],
    ["Zephaniah three seventeen", "Zephaniah 3:17"],
    ["Psalm one hundred and nineteen verse one hundred and five", "Psalm 119:105"],
    ["Song of Solomon two one", "Song of Solomon 2:1"],
    ["we read in acts 2 38", "Acts 2:38"],
    ["Revelation 21:4", "Revelation 21:4"],
    ["Genesis 1:1", "Genesis 1:1"],
  ];
  for (const [said, expected] of cases) assert.equal(first(said), expected, `"${said}"`);
});

test("a chapter on its own starts at verse 1 and covers the chapter", () => {
  const verses = labels("Psalm 23");
  assert.equal(verses[0], "Psalm 23:1");
  assert.equal(verses.length, 6);
});

test("ranges list every verse", () => {
  assert.deepEqual(labels("John 3:16-18"), ["John 3:16", "John 3:17", "John 3:18"]);
});

test("ordinary speech is not mistaken for a reference", () => {
  assert.equal(first("the answer is 2 things"), undefined);
  assert.equal(first("I am 5 minutes late"), undefined);
  assert.equal(first("good morning church"), undefined);
});

test("verse text is correct", () => {
  const v = bible.getVerse({ book: "John", chapter: 3, verse: 16 });
  assert.ok(v?.text.startsWith("For God so loved the world"));
});

test("next and previous cross chapters and books", () => {
  assert.deepEqual(bible.next({ book: "Gen", chapter: 1, verse: 31 }), { book: "Gen", chapter: 2, verse: 1 });
  assert.deepEqual(bible.next({ book: "Mal", chapter: 4, verse: 6 }), { book: "Matt", chapter: 1, verse: 1 });
  assert.deepEqual(bible.previous({ book: "Exod", chapter: 1, verse: 1 }), { book: "Gen", chapter: 50, verse: 26 });
  assert.equal(bible.next({ book: "Rev", chapter: 22, verse: 21 }), undefined);
});
