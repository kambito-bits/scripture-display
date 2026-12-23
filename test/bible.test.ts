// Tests for choosing between translations. Run with: npm test
//
// Uses three tiny made-up Bibles in a temporary folder, next to the real KJV.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { Bible, listTranslations, sameVerseIn, TranslationInfo } from "../src/main/bible";
import { findMissing, findReferences } from "../src/main/refs";
import { SettingsStore } from "../src/main/settings";

const dir = mkdtempSync(join(tmpdir(), "scripture-display-"));
after(() => rmSync(dir, { recursive: true, force: true }));

const info = (id: string, name: string, more: Partial<TranslationInfo> = {}): TranslationInfo => ({
  id, name, group: "classic", scope: "full", licence: "Public domain", credit: "", source: "", ...more,
});
const INDEX = [
  info("KJV", "King James Version"),
  info("TWENTY", "Twentieth Century New Testament", { scope: "nt" }),
  info("LATIN", "Bible with Latin Psalm Numbers", { psalms: "vulgate" }),
  info("BROKEN", "Damaged Bible"),
];

mkdirSync(join(dir, "bibles"));
copyFileSync(join(__dirname, "..", "..", "data", "kjv.json"), join(dir, "kjv.json"));
writeFileSync(join(dir, "bibles", "index.json"), JSON.stringify(INDEX));
writeFileSync(join(dir, "bibles", "broken.json.gz"), "not a real file");

function writeBible(id: string, name: string, books: unknown[]) {
  writeFileSync(join(dir, "bibles", `${id.toLowerCase()}.json.gz`), gzipSync(JSON.stringify({ id, name, books })));
}

// Matthew 2 has 4 verses here and leaves out the first and third. Mark 1 ends with a
// left-out verse, and Luke is not included at all.
writeBible("TWENTY", "Twentieth Century New Testament", [
  { osis: "Matt", name: "Matthew", chapters: [["Mt 1:1"], ["", "Mt 2:2", "", "Mt 2:4"]] },
  { osis: "Mark", name: "Mark", chapters: [["Mk 1:1", ""]] },
  { osis: "John", name: "John", chapters: [["", "Jn 1:2"]] },
]);
writeBible("LATIN", "Bible with Latin Psalm Numbers", [
  { osis: "Gen", name: "Genesis", chapters: [["Gn 1:1"]] },
  { osis: "Ps", name: "Psalm", chapters: Array.from({ length: 150 }, (_, c) => Array.from({ length: 40 }, (_, v) => `Ps ${c + 1}:${v + 1}`)) },
  { osis: "Jude", name: "Jude", chapters: [Array.from({ length: 25 }, (_, v) => `Jd 1:${v + 1}`)] },
]);

const kjv = Bible.load(dir, "KJV");
const twenty = Bible.load(dir, "TWENTY");
const latin = Bible.load(dir, "LATIN");
const ref = (book: string, chapter: number, verse: number) => ({ book, chapter, verse });

test("lists the translations from the index", () => {
  assert.deepEqual(listTranslations(dir).map((t) => t.id), ["KJV", "TWENTY", "LATIN", "BROKEN"]);
});

test("offers just the KJV when the index is missing", () => {
  assert.deepEqual(listTranslations(join(dir, "nowhere")).map((t) => t.id), ["KJV"]);
});

test("verses say which translation they come from", () => {
  assert.equal(kjv.getVerse(ref("John", 3, 16))?.translation, "KJV");
  assert.deepEqual(twenty.getVerse(ref("Matt", 1, 1)), {
    ref: ref("Matt", 1, 1), label: "Matthew 1:1", text: "Mt 1:1", translation: "TWENTY",
  });
});

test("a verse the translation leaves out is not returned", () => {
  assert.equal(twenty.getVerse(ref("Matt", 2, 3)), undefined);
});

test("next and previous step over left-out verses and missing books", () => {
  assert.deepEqual(twenty.next(ref("Matt", 1, 1)), ref("Matt", 2, 2));
  assert.deepEqual(twenty.next(ref("Matt", 2, 2)), ref("Matt", 2, 4));
  assert.deepEqual(twenty.next(ref("Mark", 1, 1)), ref("John", 1, 2));
  assert.equal(twenty.next(ref("John", 1, 2)), undefined);
  assert.deepEqual(twenty.previous(ref("John", 1, 2)), ref("Mark", 1, 1));
  assert.deepEqual(twenty.previous(ref("Matt", 2, 2)), ref("Matt", 1, 1));
  assert.equal(twenty.previous(ref("Matt", 1, 1)), undefined);
});

test("a passage shows the verses it has when the first or last is left out", () => {
  const texts = (from: number, to: number) =>
    twenty.getPassage({ start: ref("Matt", 2, from), end: ref("Matt", 2, to) }).map((v) => v.text);
  assert.deepEqual(texts(1, 2), ["Mt 2:2"]);
  assert.deepEqual(texts(2, 3), ["Mt 2:2"]);
  assert.deepEqual(texts(3, 3), []);
});

test("reports a book the translation does not have", () => {
  assert.deepEqual(findReferences("Genesis 1:1", twenty), []);
  assert.deepEqual(findMissing("Genesis 1:1 and Matthew 1:1", twenty), ["Genesis"]);
  assert.deepEqual(findMissing("Genesis 1:1 and Genesis 2:3", twenty), ["Genesis"]);
});

test("reports a verse the translation leaves out", () => {
  assert.deepEqual(findReferences("Matthew 2:3", twenty), []);
  assert.deepEqual(findMissing("Matthew 2:3", twenty), ["Matthew 2:3"]);
});

test("a verse number past the end of a chapter is missing, not swapped for the last verse", () => {
  // Matthew 2 has 4 verses in this Bible but 23 in the KJV.
  assert.deepEqual(findReferences("Matthew 2:10", twenty), []);
  assert.deepEqual(findMissing("Matthew 2:10", twenty), ["Matthew 2:10"]);
  // A range that starts inside the chapter still shows the verses there are.
  const [found] = findReferences("Matthew 2:4-10", twenty);
  assert.deepEqual(twenty.getPassage(found.passages[0]).map((v) => v.label), ["Matthew 2:4"]);
});

test("a verse number that no chapter reaches is reported", () => {
  assert.deepEqual(findReferences("John 3:99", kjv), []);
  assert.deepEqual(findMissing("John 3:99", kjv), ["John 3:99"]);
});

test("ordinary speech and found verses are not reported as missing", () => {
  assert.deepEqual(findMissing("the answer is 2 things", twenty), []);
  assert.deepEqual(findMissing("John 3:16", kjv), []);
});

test("Psalms use the translation's own numbering", () => {
  // Psalm 9 has 20 verses in the KJV, but 39 in Bibles numbered like the Latin Vulgate.
  assert.deepEqual(findReferences("Psalm 9:30", kjv), []);
  assert.equal(findReferences("Psalm 9:30", latin)[0]?.passages[0].start.verse, 30);
});

test("switching finds the same verse in the new translation", () => {
  const verse = kjv.getVerse(ref("Jude", 1, 1))!;
  assert.equal(sameVerseIn(verse, kjv, latin).verse?.text, "Jd 1:1");
});

test("switching explains when the new translation has no such verse", () => {
  const result = sameVerseIn(kjv.getVerse(ref("John", 3, 16))!, kjv, twenty);
  assert.equal(result.verse, undefined);
  assert.equal(result.reason, "John 3:16 is not in the Twentieth Century New Testament");
});

test("switching does not swap in a different psalm", () => {
  const result = sameVerseIn(kjv.getVerse(ref("Ps", 23, 1))!, kjv, latin);
  assert.equal(result.verse, undefined);
  assert.match(result.reason ?? "", /numbers the Psalms differently/);
  // Other books are numbered alike.
  assert.equal(sameVerseIn(kjv.getVerse(ref("Jude", 1, 1))!, kjv, latin).verse?.text, "Jd 1:1");
});

test("switching does not swap in a verse from a chapter that is divided differently", () => {
  // Matthew 2 has 23 verses in the KJV and 4 here, so its verse 2 may be other words.
  const result = sameVerseIn(kjv.getVerse(ref("Matt", 2, 2))!, kjv, twenty);
  assert.equal(result.verse, undefined);
  assert.equal(result.reason, "The Twentieth Century New Testament numbers the verses of Matthew 2 differently");
});

test("switching goes by the numbering of the verse on the TV, not of the last Bible chosen", () => {
  // The TV kept KJV Psalm 23 when the operator chose LATIN. Going back to the KJV is safe...
  const kept = kjv.getVerse(ref("Ps", 23, 1))!;
  assert.equal(sameVerseIn(kept, kjv, kjv).verse?.text, kept.text);
  // ...and a psalm from LATIN stays put when the KJV is chosen.
  assert.equal(sameVerseIn(latin.getVerse(ref("Ps", 23, 1))!, latin, kjv).verse, undefined);
});

test("the saved translation defaults to the KJV and is remembered", () => {
  const file = join(dir, "settings.json");
  assert.equal(new SettingsStore(file).get().translationId, "KJV");
  new SettingsStore(file).update({ translationId: "TWENTY" });
  assert.equal(new SettingsStore(file).get().translationId, "TWENTY");
});

test("an unknown or damaged saved translation falls back to the KJV", () => {
  assert.equal(Bible.loadOrKjv(dir, "TWENTY").translation.id, "TWENTY");
  assert.equal(Bible.loadOrKjv(dir, "GONE").translation.id, "KJV");
  assert.equal(Bible.loadOrKjv(dir, "BROKEN").translation.id, "KJV");
  assert.equal(Bible.loadOrKjv(dir, null as unknown as string).translation.id, "KJV");
});
