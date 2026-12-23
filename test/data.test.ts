// Checks the Bible files that ship with the app (data/bibles). Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";

interface IndexEntry {
  id: string;
  name: string;
  group: string;
  scope: "full" | "nt" | "ot" | "partial";
  licence: string;
  credit: string;
  source: string;
  psalms?: "vulgate";
}
interface BibleFile {
  id: string;
  name: string;
  books: { osis: string; name: string; chapters: string[][] }[];
}

const DATA = join(__dirname, "..", "..", "data");
const index = JSON.parse(readFileSync(join(DATA, "bibles", "index.json"), "utf8")) as IndexEntry[];
const kjv = JSON.parse(readFileSync(join(DATA, "kjv.json"), "utf8")) as BibleFile;
const others = index
  .filter((entry) => entry.id !== "KJV")
  .map((entry) => {
    const zipped = readFileSync(join(DATA, "bibles", `${entry.id.toLowerCase()}.json.gz`));
    return { entry, bible: JSON.parse(gunzipSync(zipped).toString("utf8")) as BibleFile };
  });

function verse(bible: BibleFile, osis: string, chapter: number, number: number): string | undefined {
  return bible.books.find((b) => b.osis === osis)?.chapters[chapter - 1]?.[number - 1];
}

test("the index lists the KJV first, then exactly the files in the folder", () => {
  assert.equal(index[0].id, "KJV");
  const listed = others.map(({ entry }) => `${entry.id.toLowerCase()}.json.gz`).sort();
  const present = readdirSync(join(DATA, "bibles")).filter((f) => f !== "index.json").sort();
  assert.deepEqual(present, listed);
  assert.equal(new Set(index.map((e) => e.id)).size, index.length, "ids are unique");
});

test("every Bible names itself, its licence and its source", () => {
  for (const entry of index) {
    for (const key of ["name", "group", "scope", "licence", "credit", "source"] as const) {
      assert.ok(entry[key], `${entry.id} has no ${key}`);
    }
  }
  for (const { entry, bible } of others) {
    assert.equal(bible.id, entry.id);
    assert.equal(bible.name, entry.name);
  }
});

test("books use the KJV's codes, names and order", () => {
  const order = kjv.books.map((b) => `${b.osis} ${b.name}`);
  for (const { entry, bible } of others) {
    const books = bible.books.map((b) => `${b.osis} ${b.name}`);
    assert.deepEqual(books, order.filter((b) => books.includes(b)), entry.id);
  }
});

test("each Bible has the books its scope promises", () => {
  for (const { entry, bible } of others) {
    const hasGenesis = !!verse(bible, "Gen", 1, 1);
    const hasJohn = !!verse(bible, "John", 3, 16);
    if (entry.scope === "full") assert.equal(bible.books.length, 66, entry.id);
    if (entry.scope === "nt") assert.equal(bible.books.length, 27, entry.id);
    if (entry.scope === "full" || entry.scope === "ot") assert.ok(hasGenesis, `${entry.id} Genesis 1:1`);
    if (entry.scope === "full" || entry.scope === "nt") assert.ok(hasJohn, `${entry.id} John 3:16`);
  }
});

test("verse text has no leftover markup, notes or stray spaces", () => {
  const bad = /[<>[\]{}|\\`*_=#¶⌞⌟〚〛\ufffd]|\s{2}|^\s|\s$|&\w+;|--/;
  for (const { entry, bible } of others) {
    for (const book of bible.books) {
      book.chapters.forEach((verses, c) => {
        assert.ok(verses.length > 0, `${entry.id} ${book.osis} ${c + 1} is empty`);
        assert.ok(verses[verses.length - 1], `${entry.id} ${book.osis} ${c + 1} ends with an empty verse`);
        verses.forEach((text, v) => {
          assert.equal(typeof text, "string");
          assert.doesNotMatch(text, bad, `${entry.id} ${book.osis} ${c + 1}:${v + 1}`);
        });
      });
    }
  }
});

test("printed headings are not stuck to the verses", () => {
  // The Hebrew letters that head the parts of Psalm 119, and the five "books" of the Psalms.
  const letters = /^(\p{Script=Hebrew}|(aleph|beth|g[hy]?imel|daleth|teth|lamed|samech|resh?)\b)|\b(ALEPH|BETH?|GIMEL|DALETH?|TETH?|LAMEDH?|MEM|NUN|SAMEKH|RESH|TAV)$|[.!?”] He$/iu;
  for (const bible of [kjv, ...others.map((o) => o.bible)]) {
    const psalms = bible.books.find((b) => b.osis === "Ps")?.chapters ?? [];
    for (const text of [...(psalms[117] ?? []), ...(psalms[118] ?? [])]) assert.doesNotMatch(text, letters, bible.id);
    for (const chapter of psalms) assert.doesNotMatch(chapter[0], /^BOOK |ALEPH/, bible.id);
  }
});

test("speakers' names are not mixed into the Song of Solomon", () => {
  for (const { bible } of others) {
    const song = bible.books.find((b) => b.osis === "Song")?.chapters ?? [];
    for (const text of [song[4]?.[0], song[5]?.[12], song[7]?.[4]]) {
      assert.doesNotMatch(text ?? "", /Woman:|speaking to|[.!?”] (Friends|Beloved|Lover)\b(?! of)/, bible.id);
    }
  }
});

test("well-known verses sit at the right numbers", () => {
  const known: [string, number, number, RegExp][] = [
    ["Gen", 1, 1, /^In the b[ei]g[iy]n.*God/],
    ["Isa", 53, 5, /wound|pierced/],
    ["Mal", 4, 1, /da[iy]/],
    ["Matt", 5, 3, /poor|pore|povre|destitute/i],
    ["John", 3, 16, /world/],
    ["John", 11, 35, /wept|wepte|tears|cried/i],
    ["Rom", 8, 28, /together|togidere|for the best|works for the good/i],
    ["Rom", 12, 1, /sacrif|living offering/i],
    ["Rev", 22, 20, /com/i],
  ];
  for (const { entry, bible } of others) {
    for (const [osis, chapter, number, words] of known) {
      if (!bible.books.some((b) => b.osis === osis)) continue;
      assert.match(verse(bible, osis, chapter, number) ?? "", words, `${entry.id} ${osis} ${chapter}:${number}`);
    }
  }
});

test("Bibles marked as using Latin psalm numbers have the shepherd psalm at 22, the others at 23", () => {
  const shepherd = /shep|shall not want|I shall want nothing|nothing will be lacking|no thing schal faile/i;
  for (const { entry, bible } of others) {
    if (!bible.books.some((b) => b.osis === "Ps")) continue;
    const number = entry.psalms === "vulgate" ? 22 : 23;
    assert.match(verse(bible, "Ps", number, 1) ?? "", shepherd, `${entry.id} Psalm ${number}`);
  }
});

test("Bibles that are under copyright carry their owner's credit and Creative Commons licence", () => {
  for (const id of ["LSV", "FBV", "ULB", "TCENT"]) {
    const entry = index.find((e) => e.id === id)!;
    assert.match(entry.licence, /creativecommons\.org\/licenses\/by(-sa)?\/4\.0/, id);
    assert.match(entry.credit, /©.*CC BY(-SA)? 4\.0/, id);
  }
});

test("a verse that a translation leaves out is blank and does not shift the next one", () => {
  const bsb = others.find(({ entry }) => entry.id === "BSB")!.bible;
  assert.equal(verse(bsb, "Acts", 8, 37), "");
  assert.match(verse(bsb, "Acts", 8, 38)!, /chariot/);
});

// Chapters whose number of verses differs from the KJV because the translation itself numbers them
// differently. Anything not listed here means that a verse was lost or added by mistake.
const ROMANS_DOXOLOGY = ["Rom 14:26", "Rom 16:24"]; // printed after chapter 14, not at the end
const OWN_NUMBERING: Record<string, string[]> = {
  WEB: ROMANS_DOXOLOGY,
  WEBBE: ROMANS_DOXOLOGY,
  WMB: ROMANS_DOXOLOGY,
  WMBB: ROMANS_DOXOLOGY,
  TCENT: [...ROMANS_DOXOLOGY, "3John 1:15"],
  LSV: ["3John 1:15", "Rev 12:18"],
  FBV: ["3John 1:15"],
  ULB: ["3John 1:15", "Rev 12:18"],
  NHEB: ["Rev 12:18"],
  NHEBJE: ["Rev 12:18"],
  NHEBME: ["Rev 12:18"],
  OEB: ["3John 1:15", "Rev 12:18"],
  OEBCW: ["3John 1:15", "Rev 12:18"],
  GENEVA: [
    "Num 12:15", "Num 29:39", "1Sam 23:28", "2Sam 1:26", "Esth 2:22", "Job 6:29", "Job 38:38", "Job 41:25",
    "Ps 13:5", "Ps 72:19", "Prov 8:35", "Eccl 5:19", "Eccl 6:10", "Song 1:16", "Song 6:12", "Isa 52:14",
    "Jer 49:38", "Ezek 20:48", "Dan 4:34", "Hos 13:15", "Hag 1:14", "Luke 15:31", "Rom 1:31", "2Cor 13:13",
    "Gal 1:23", "2John 1:12", "Rev 12:18",
  ],
  NOYES: ["Isa 39:7", "John 21:24"],
  ANDERSON: [
    "Matt 19:29", "Acts 23:34", "2Cor 13:13", "1Thess 2:19", "2Tim 3:16", "Heb 13:24", "1Pet 1:24",
    "1John 5:20", "Jude 1:24", "Rev 4:10",
  ],
  TYNDALE: ["Acts 19:40", "2Cor 13:13"],
};
// The Bibles that follow the Latin numbering differ in too many chapters to list.
const LATIN_NUMBERING: Record<string, number> = { CPDV: 210, DRC: 210, WYCLIFFE: 231 };

test("every chapter has the KJV's number of verses, apart from the known exceptions", () => {
  for (const { entry, bible } of others) {
    const different: string[] = [];
    for (const book of bible.books) {
      const chapters = kjv.books.find((b) => b.osis === book.osis)!.chapters;
      book.chapters.forEach((verses, i) => {
        if (verses.length !== chapters[i]?.length) different.push(`${book.osis} ${i + 1}:${verses.length}`);
      });
      if (entry.psalms !== "vulgate") assert.equal(book.chapters.length, chapters.length, `${entry.id} ${book.osis}`);
    }
    if (entry.psalms === "vulgate") assert.equal(different.length, LATIN_NUMBERING[entry.id], entry.id);
    else assert.deepEqual(different, OWN_NUMBERING[entry.id] ?? [], entry.id);
  }
});
