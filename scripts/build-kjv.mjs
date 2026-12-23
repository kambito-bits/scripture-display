// Builds data/kjv.json from the public-domain KJV in scrollmapper/bible_databases.
//
// Usage:  node scripts/build-kjv.mjs [path-to-KJV.json]
// With no path it downloads the file from GitHub.
//
// Output shape (small and fast to load):
//   { "id": "KJV", "name": "King James Version", "books": [
//       { "osis": "Gen", "name": "Genesis", "chapters": [ ["verse 1", "verse 2", ...], ... ] }, ... ] }

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const SOURCE =
  "https://raw.githubusercontent.com/scrollmapper/bible_databases/master/formats/json/KJV.json";

// The 66 books in order: [OSIS code, display name].
export const BOOKS = [
  ["Gen", "Genesis"], ["Exod", "Exodus"], ["Lev", "Leviticus"], ["Num", "Numbers"],
  ["Deut", "Deuteronomy"], ["Josh", "Joshua"], ["Judg", "Judges"], ["Ruth", "Ruth"],
  ["1Sam", "1 Samuel"], ["2Sam", "2 Samuel"], ["1Kgs", "1 Kings"], ["2Kgs", "2 Kings"],
  ["1Chr", "1 Chronicles"], ["2Chr", "2 Chronicles"], ["Ezra", "Ezra"], ["Neh", "Nehemiah"],
  ["Esth", "Esther"], ["Job", "Job"], ["Ps", "Psalm"], ["Prov", "Proverbs"],
  ["Eccl", "Ecclesiastes"], ["Song", "Song of Solomon"], ["Isa", "Isaiah"], ["Jer", "Jeremiah"],
  ["Lam", "Lamentations"], ["Ezek", "Ezekiel"], ["Dan", "Daniel"], ["Hos", "Hosea"],
  ["Joel", "Joel"], ["Amos", "Amos"], ["Obad", "Obadiah"], ["Jonah", "Jonah"],
  ["Mic", "Micah"], ["Nah", "Nahum"], ["Hab", "Habakkuk"], ["Zeph", "Zephaniah"],
  ["Hag", "Haggai"], ["Zech", "Zechariah"], ["Mal", "Malachi"],
  ["Matt", "Matthew"], ["Mark", "Mark"], ["Luke", "Luke"], ["John", "John"],
  ["Acts", "Acts"], ["Rom", "Romans"], ["1Cor", "1 Corinthians"], ["2Cor", "2 Corinthians"],
  ["Gal", "Galatians"], ["Eph", "Ephesians"], ["Phil", "Philippians"], ["Col", "Colossians"],
  ["1Thess", "1 Thessalonians"], ["2Thess", "2 Thessalonians"], ["1Tim", "1 Timothy"],
  ["2Tim", "2 Timothy"], ["Titus", "Titus"], ["Phlm", "Philemon"], ["Heb", "Hebrews"],
  ["Jas", "James"], ["1Pet", "1 Peter"], ["2Pet", "2 Peter"], ["1John", "1 John"],
  ["2John", "2 John"], ["3John", "3 John"], ["Jude", "Jude"], ["Rev", "Revelation"],
];

async function loadSource(path) {
  if (path) return JSON.parse(readFileSync(path, "utf8"));
  const res = await fetch(SOURCE);
  if (!res.ok) throw new Error(`Download failed: ${res.status}`);
  return res.json();
}

const src = await loadSource(process.argv[2]);
if (src.books.length !== 66) throw new Error(`Expected 66 books, got ${src.books.length}`);

let verseCount = 0;
const books = src.books.map((book, i) => {
  const [osis, name] = BOOKS[i];
  const chapters = book.chapters.map((ch) =>
    ch.verses.map((v) => {
      verseCount++;
      // The source marks KJV italics (added words) with [square brackets]; drop the brackets.
      // Psalm 119 has a Hebrew letter as a heading for each part ("\u05d0 ALEPH."); drop those too.
      return v.text.replace(/[\[\]]/g, "").replace(/^\s*[\u05d0-\u05ea]\s*[A-Z]+\.\s*/, "").trim();
    }),
  );
  return { osis, name, chapters };
});

if (verseCount !== 31102) throw new Error(`Expected 31102 verses, got ${verseCount}`);

mkdirSync("data", { recursive: true });
writeFileSync(
  "data/kjv.json",
  JSON.stringify({ id: "KJV", name: "King James Version", books }),
);
console.log(`Wrote data/kjv.json with ${verseCount} verses.`);
