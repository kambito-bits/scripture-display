// Builds data/bibles/*.json.gz and data/bibles/index.json: every English Bible the app
// offers besides the KJV (which scripts/build-kjv.mjs makes).
//
// Usage:  node scripts/build-bibles.mjs [--cache <folder>]
//
// Most texts come from three public GitHub collections, each pinned to one exact commit so that
// a rebuild always gives the same files. The rest come from eBible.org, which updates its files
// from time to time: the build stops if one has changed, so that the new text gets checked.
// With --cache the downloads are kept in that folder and reused.
//
// Each file has the same shape as data/kjv.json (see build-kjv.mjs), gzipped. A verse that a
// translation leaves out (for example Acts 8:37 in most modern Bibles) is an empty string, so
// the verse numbers after it stay right. Books that a translation does not have are left out.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync, inflateRawSync } from "node:zlib";

const SCROLLMAPPER = "scrollmapper/bible_databases/59b18c5af5845728c275d5b7178ad0d024172b1f/formats/json";
const OPEN_BIBLES = "seven1m/open-bibles/3c3298f0e12b14f279c3080851e07745d8403d0a";
const EBIBLE = "BibleNLP/ebible/2bde52b4c2cfd7056cf4ed07c48969647df79744";

// ---------- The list of Bibles ----------
//
// To leave a Bible out of the app, add its id here and run this script again.
const SWITCHED_OFF = [
  "BBE", // Public domain in the US only. UK copyright is likely to run until the end of 2038.
  "LEB", // Copyrighted. Free to give away, but selling an app that has it brings yearly reports to the owner.
];

const PD = "Public domain";
// Light updates of the KJV. See "Credits and licences" in the README.
const KJV_BASED = "Public domain (in the UK, the Crown's rights in the KJV may also apply)";
const CC0 = "CC0 (public domain dedication)";
const BY = "CC BY 4.0 (creativecommons.org/licenses/by/4.0)";
const BY_SA = "CC BY-SA 4.0 (creativecommons.org/licenses/by-sa/4.0)";

const BIBLES = [
  // Modern English
  { id: "BSB", name: "Berean Standard Bible", group: "modern", licence: PD, credit: "Berean Bible Translation Committee, berean.bible", from: ["usfx", "eng-bsb"] },
  { id: "WEB", name: "World English Bible", group: "modern", licence: PD, credit: "eBible.org. World English Bible is a trademark of eBible.org.", from: ["usfx", "eng-web"], note: "Uses the name Yahweh. Romans 16:25-27 is at Romans 14:24-26." },
  { id: "WEBBE", name: "World English Bible, British Edition", group: "modern", licence: PD, credit: "eBible.org. World English Bible is a trademark of eBible.org.", from: ["usfx", "eng-gb-webbe"], note: "British spelling, and LORD in place of Yahweh. Romans 16:25-27 is at Romans 14:24-26." },
  { id: "NHEB", name: "New Heart English Bible", group: "modern", licence: PD, credit: "Wayne A. Mitchell, editor", from: ["json", "NHEB"] },
  { id: "NHEBJE", name: "New Heart English Bible, Jehovah Edition", group: "modern", licence: PD, credit: "Wayne A. Mitchell, editor", from: ["json", "NHEBJE"], note: "Uses the name Jehovah." },
  { id: "NHEBME", name: "New Heart English Bible, Messianic Edition", group: "modern", licence: PD, credit: "Wayne A. Mitchell and Mark D. Harness, editors", from: ["json", "NHEBME"], note: "Uses Hebrew names such as Yeshua." },
  { id: "OEB", name: "Open English Bible (US spelling)", group: "modern", licence: CC0, credit: "Open English Bible, openenglishbible.org", from: ["osis", "eng-us-oeb"], note: "Unfinished: the New Testament, Psalms and some shorter Old Testament books." },
  { id: "OEBCW", name: "Open English Bible (UK spelling)", group: "modern", licence: CC0, credit: "Open English Bible, openenglishbible.org", from: ["osis", "eng-gb-oeb"], note: "Unfinished: the New Testament, Psalms and some shorter Old Testament books." },
  { id: "ACV", name: "A Conservative Version", group: "modern", licence: PD, credit: "Walter L. Porter", from: ["json", "ACV"] },
  { id: "CPDV", name: "Catholic Public Domain Version", group: "modern", licence: PD, credit: "Ronald L. Conte Jr., sacredbible.org", from: ["json", "CPDV"] },
  { id: "AKJV", name: "American King James Version", group: "modern", licence: KJV_BASED, credit: "Michael Peter (Stone) Engelbrite", from: ["json", "AKJV"], note: "The King James wording with modern spelling." },
  { id: "UKJV", name: "Updated King James Version", group: "modern", licence: KJV_BASED, credit: "I love Jesus (UKJV).", from: ["json", "UKJV"], note: "The King James wording with modern spelling." },
  { id: "MSB", name: "Majority Standard Bible", group: "modern", licence: PD, credit: "Berean Bible Translation Committee, majoritybible.com", from: ["ebible", "engmsb", "fa4022334ff9500d97d5fbe81da189bfb1e2c4252f723fe0c2a4000f6838c40f"], note: "Like the Berean Standard Bible, with the New Testament from the Majority Text." },
  { id: "WMB", name: "World Messianic Bible", group: "modern", licence: PD, credit: "eBible.org. World Messianic Bible is a trademark of eBible.org.", from: ["ebible", "engwmb", "2bc6b713abb61122373ee492b9594508bcc83f06ede0d6b41b923c13efe1a6a0"], note: "Uses Hebrew names such as Yeshua. Romans 16:25-27 is at Romans 14:24-26." },
  { id: "WMBB", name: "World Messianic Bible, British Edition", group: "modern", licence: PD, credit: "eBible.org. World Messianic Bible is a trademark of eBible.org.", from: ["ebible", "engwmbb", "56eeed20a66ee90e15185f1931d477182ec338fcc283c0e523058598fec10aa3"], note: "Uses Hebrew names such as Yeshua. British spelling. Romans 16:25-27 is at Romans 14:24-26." },
  { id: "LSV", name: "Literal Standard Version", group: "modern", licence: BY_SA, credit: "Literal Standard Version (LSV), © 2020 Covenant Press and the Covenant Christian Coalition. CC BY-SA 4.0. Brackets, line marks and Hebrew letter headings removed.", from: ["ebible", "englsv", "1836635de72b3d25f05062a81c0569553ba73ce59db260cc6d27362d9ca012fb"], note: "Very literal. Uses the name YHWH." },
  { id: "FBV", name: "Free Bible Version", group: "modern", licence: BY_SA, credit: "Free Bible Version, © 2018 Dr. Jonathan Gallagher. CC BY-SA 4.0.", from: ["ebible", "engfbv", "ee186a4250b3ad0e18921bb40f0d70e48dae5d390470809024aca950fee631a2"], note: "Everyday modern English." },
  { id: "ULB", name: "Unlocked Literal Bible", group: "modern", licence: BY_SA, credit: "Unlocked Literal Bible, © 2017 Door43 World Missions Community. CC BY-SA 4.0.", from: ["ebible", "engULB", "e1ab8ffcd24c5b8bda5cf6c4bdae549a00303edeae7183e81ebe80928a5056a7"] },
  { id: "TCENT", name: "Text-Critical English New Testament", group: "modern", licence: BY, credit: "The Text-Critical English New Testament, © 2022 Robert Adam Boyd. CC BY 4.0.", from: ["ebible", "engtcent", "233b631c5e60c3ffb3031324cade8c065382fca3fcea9f5009dd55febc174800"], note: "Yoʋ, with a curved u, means more than one person. Romans 16:25-27 is at Romans 14:24-26." },
  { id: "LEB", name: "Lexham English Bible", group: "modern", licence: "Copyrighted, free to use under the Lexham licence", credit: "Scripture quotations marked (LEB) are from the Lexham English Bible. Copyright 2012 Logos Bible Software. Lexham is a registered trademark of Logos Bible Software.", from: ["json", "LEB"] },
  { id: "BBE", name: "Bible in Basic English", group: "modern", licence: "Public domain in the US", credit: "S. H. Hooke, editor", from: ["usfx", "eng-bbe"], note: "Uses a vocabulary of about 1,000 simple words." },

  // Classic English
  { id: "ASV", name: "American Standard Version", group: "classic", licence: PD, credit: "Public domain", from: ["json", "ASV"] },
  { id: "RV", name: "Revised Version", group: "classic", licence: PD, credit: "Public domain", from: ["ebible", "eng-rv", "ef0d4062e62ea767ca1eb7f412360b9e3eac4539f709f9c4f0ead5bde43a93d7"] },
  { id: "JPS", name: "Jewish Publication Society Bible (1917)", group: "classic", licence: PD, credit: "Jewish Publication Society", from: ["ebible", "engjps", "c9a7acf8cc9e966e8b0bab02d108ec8f451012bc6c8d2c771cf9fc4655d61173"] },
  { id: "LEESER", name: "Leeser Bible", group: "classic", licence: PD, credit: "Isaac Leeser", from: ["ebible", "englee", "37097483b80308a0e21adc07300496802da66f22e03a9267b08111f75469c7cc"] },
  { id: "DARBY", name: "Darby Bible", group: "classic", licence: PD, credit: "John Nelson Darby", from: ["zefania", "eng-darby"] },
  { id: "YLT", name: "Young's Literal Translation", group: "classic", licence: PD, credit: "Robert Young", from: ["json", "YLT"] },
  { id: "DRC", name: "Douay-Rheims Bible (Challoner)", group: "classic", licence: PD, credit: "Revised by Bishop Richard Challoner", from: ["usfx", "eng-dra"] },
  { id: "WEBSTER", name: "Webster Bible", group: "classic", licence: PD, credit: "Noah Webster", from: ["json", "Webster"] },
  { id: "ROTHERHAM", name: "Rotherham's Emphasized Bible", group: "classic", licence: PD, credit: "Joseph Bryant Rotherham", from: ["json", "Rotherham"], note: "Extra commas and dashes mark words to stress when reading aloud." },
  { id: "GENEVA", name: "Geneva Bible", group: "classic", licence: PD, credit: "Public domain", from: ["json", "Geneva1599"], note: "Original 1599 spelling." },
  { id: "NOYES", name: "Noyes Bible", group: "classic", licence: PD, credit: "George R. Noyes", from: ["json", "Noyes"], note: "Job to Malachi and the New Testament." },
  { id: "TCNT", name: "Twentieth Century New Testament", group: "classic", licence: PD, credit: "Public domain", from: ["json", "Twenty"] },
  { id: "ANDERSON", name: "Anderson New Testament", group: "classic", licence: PD, credit: "Henry Tompkins Anderson", from: ["json", "Anderson"] },
  { id: "HAWEIS", name: "Haweis New Testament", group: "classic", licence: PD, credit: "Thomas Haweis", from: ["json", "Haweis"] },
  { id: "TYNDALE", name: "Tyndale New Testament", group: "classic", licence: PD, credit: "William Tyndale", from: ["ebible-nt", "eng-engtnt"], note: "Original spelling from the 1500s." },
  { id: "WYCLIFFE", name: "Wycliffe Bible", group: "classic", licence: PD, credit: "John Wycliffe and John Purvey", from: ["json", "Wycliffe"], note: "Middle English, with its original spelling." },
];

// ---------- Corrections ----------
//
// Exact fixes for slips in the downloaded files (never in the translation itself): notes that
// were pasted into a verse, and typing errors. Each one stops the build if it no longer fits.
const FIXES = {
  ACV: [
    // Notes standing in for verses this translation leaves out.
    ["Acts 8:37", /^\[This verse in not in the majority.*$/, ""],
    ["Acts 15:34", /^\[This verse is not in the majority.*$/, ""],
    ["Acts 24:7", /^\[This verse is not in the majority.*$/, ""],
  ],
  ANDERSON: [
    ["Rev 22:21", / DENARIUS\..*$/s, ""], // A table of coins printed after the last verse.
    ["Matt 26:31", "you will he offended", "you will be offended"],
    ["Luke 5:31", "arid", "and"],
    ["Luke 7:12", "tho city", "the city"],
    ["John 14:20", "In that clay", "In that day"],
    ["John 14:20", "arid", "and"],
    ["Acts 13:46", "tho Gentiles", "the Gentiles"],
    ["Acts 15:18", "bis works", "his works"],
    ["Rev 1:16", "arid", "and"],
    ["Rev 19:8", "arid", "and"],
  ],
  DARBY: [["Zech 9:9", "rIding", "riding"]],
  DRC: [
    ["Ezra 8:29", "beep them", "keep them"],
    ["Esth 3:9", "they may he", "they may be"],
    ["Esth 4:13", "the king a house", "the king’s house"],
    ["Ps 79:1", "shall he changed", "shall be changed"],
    ["Prov 6:20", "beep the", "keep the"],
    ["Isa 5:5", "wnat", "what"],
    ["Luke 17:35", "keft", "left"],
  ],
  CPDV: [["Acts 20:7", / The expression “first Sabbath” refers.*$/, ""]], // Translator's note.
  GENEVA: [["Ps 75:1", "toAsaph", "to Asaph"]],
  HAWEIS: [
    ["Luke 17:36", "TEXT OMITTED", ""],
    ["Eph 3:13", "Wherefore 1 ", "Wherefore I "],
    ["Rev 22:21", " THE END.", ""],
  ],
  LEB: [
    ["Mark 16:8", / 〚.*$/, ""], // The "shorter ending", a separate passage.
    ["John 5:3", /The majority of later manuscripts.*$/, ""],
    ["John 5:4", /^.*$/, ""],
    ["1John 5:7", /,Later Latin manuscripts.*$/, ","],
    ["1John 5:8", /^And there are three that testify on earth” /, ""],
    ["Ezra 2:25", "Αrim", "Arim"], // A Greek letter that looks like A.
    ["Ezek 39:9", "“ʻ“", "“‘“"],
    ["Ezek 39:14", "ʻ“", "‘“"],
  ],
  NHEB: [["Rev 14:1", "4I saw", "I saw"]],
  NHEBJE: [["Rev 14:1", "4I saw", "I saw"]],
  NHEBME: [["Rev 14:1", "4I saw", "I saw"]],
  NOYES: [
    ["Prov 31:28", "[saving,]", "saying,"],
    ["Ps 79:9", "F or", "For"],
    ["Ps 80:19", "we may he saved", "we may be saved"],
    ["Isa 39:7", "they shall he eunuchs", "they shall be eunuchs"],
    ["Matt 4:8", "him m an", "him to an"],
    ["Matt 19:8", "you m put", "you to put"],
    ["Matt 21:2", "Go m the", "Go to the"],
    ["Matt 22:15", "how l they", "how they"],
    ["Mark 4:11", /; t\s*$/, ";"],
    ["Mark 10:23", "kingdom t of", "kingdom of"],
    ["Luke 9:13", "for l all", "for all"],
    ["Luke 21:14", "meditate l beforehand", "meditate beforehand"],
    ["Luke 23:23", "should he crucified", "should be crucified"],
    ["John 5:11", /\. T\s*$/, "."],
    ["Rom 15:17", "pertaining m God", "pertaining to God"],
    ["1Cor 2:13", "spiritual l with", "spiritual with"],
    ["1Tim 1:12", /, t\s*$/, ","],
    ["Jas 3:13", "among you P let", "among you? let"],
    ["1John 3:1", "of God l For", "of God! For"],
    ["Rev 16:14", "God l Almighty", "God Almighty"],
  ],
  OEB: [["Mark 16:20", /\s+But all that had been revealed.*$/s, ""]], // The "shorter ending", a separate passage.
  OEBCW: [["Mark 16:20", /\s+But all that had been revealed.*$/s, ""]],
  ROTHERHAM: [
    ["Gen 45:27", "unto them h then", "unto them then"],
    ["Esth 9:12", "it may he performed", "it may be performed"],
    ["Prov 10:24", "shall he granted", "shall be granted"],
    ["Ezek 48:10", "shall he the holy", "shall be the holy"],
    ["Amos 7:17", "shall he apportioned", "shall be apportioned"],
    ["Isa 62:4", "Thou shalt he termed", "Thou shalt be termed"],
    ["Jer 20:4", '["magor" i.e. a] ', ""],
    ["Jer 52:7", "()the Chaldeans", "(the Chaldeans"],
    ["Rev 9:11", ' ["=Destroyer"]', ""],
    ["Ezek 15:5", "when!the", "when the"],
    ["Ezek 30:7", "And:his", "And his"],
    ["Mark 14:10", "one of he twelve", "one of the twelve"],
    ["Mark 16:20", / OTHERWISE\..*$/, ""], // The "shorter ending", a separate passage.
  ],
  TCNT: [["Matt 15:29", /, you will do what not only.*$/, ""]], // Part of Matthew 21:21, pasted twice.
  TYNDALE: [
    ["John 18:8", "saydeIesus", "sayde Iesus"],
    ["1Thess 4:14", "IeIesus", "Iesus"],
  ],
  UKJV: [["Ps 119:24", "counsellors.leth.", "counsellors."]],
  WYCLIFFE: [["Ezek 6:5", "dnA", "And"]],
};

/** Verses that a downloaded file puts under the wrong number: [number in the file, right number]. */
const RENUMBER = {
  // Anderson prints Romans 2:16 straight after verse 12, and the file then counted on from there.
  ANDERSON: { "Rom 2:13": 16, "Rom 2:14": 13, "Rom 2:15": 14, "Rom 2:16": 15 },
};

/** Clean-up that applies to every verse of one Bible, before the general clean-up. */
const CLEAN = {
  // Speakers' names in the Song of Solomon, which the file runs on from the verse before.
  NHEB: dropSpeakers,
  NHEBJE: dropSpeakers,
  NHEBME: dropSpeakers,
  // The Hebrew letter headings of Psalm 119 and the acrostic psalms.
  ASV: (t) => t.replace(/[\u05d0-\u05ea]\s*[A-Z]+\.\s*/g, ""),
  // Psalm titles in angle brackets, and lines that are only dots or stars, which mark places
  // where the translators found no clear meaning.
  BBE: (t) => (/^[.*\s]+$/.test(t) ? "" : t.replace(/<[^>]*>/g, "").replace(/\*\*\*/g, "…")),
  DARBY: (t) => t.replace(/^Not available$/, "").replace(/\*/g, ""),
  // Cross-references to the story behind a psalm, such as "2 Kings 22", after its title.
  DRC: (t) => t.replace(/ \[?[12] Kings \d+\.?\]?\s*$/, ""),
  // Printers' endnotes such as "Vnto the Galatians written from Rome."
  GENEVA: (t) => t.replace(/ (The (first|seconde?) Epistle|Vnto the|To Titus, elect|Written)[^.]*\b(written|from)\b.*$/, ""),
  HAWEIS: (t) => t.replace(/\\p/g, ""),
  LEB: (t) => t.replace(/<\/?[a-z]+>/g, ""),
  // The Hebrew Bible's own verse numbers, such as (51-3), where they differ.
  // Also the "BOOK I" headings in the Psalms.
  JPS: (t) => t.replace(/\(\d+[-:]\d+\)/g, "").replace(/^\s*BOOK [IV]+\s+/, ""),
  LEESER: (t) => t.replace(/\(\d+[-:]\d+\)|[°•]/g, "").replace(/^\s*BOOK [A-Z]+:\s*/, ""),
  // Marks between lines of poetry.
  LSV: (t) => t.replace(/\|\|/g, " "),
  // The Hebrew word that follows "salvation" in brackets, and the mark in "Shavu`ot".
  WMB: (t) => t.replace(/ \[yeshu`ah\]/g, "").replace(/`/g, "’"),
  WMBB: (t) => t.replace(/ \[yeshu`ah\]/g, "").replace(/`/g, "’"),
  // Explanations that Noyes added in brackets, and the speakers' names in the Song of Solomon.
  // His other bracketed words are part of the sentence and stay.
  NOYES: (t) =>
    t
      .replace(/\[(M|Lad|Lov|Br|Sis)\.\]/g, "")
      .replace(/ \[(the enemy|Edom|the king|the city|the angels?|Jehovah|a kesita|the strife|strife|Massah|the lion of God|not Safety[^\]]*)\]/g, ""),
  // Meanings of names, such as Babel [="Confusion"], and rows of stars between songs.
  ROTHERHAM: (t) => t.replace(/ ?\[="[^\]]*\]/g, "").replace(/ \["No people of mine"\]/, "").replace(/\[\*+\]/g, ""),
  // Printers' endnotes that follow the last verse of a book.
  TYNDALE: (t) => t.replace(/\s*‘.*$/s, ""),
  WYCLIFFE: (t) => t.replace(/`/g, ""),
  YLT: (t) => t.replace(/`/g, "‘").replace(/'/g, "’"),
};

function dropSpeakers(text) {
  return text.replace(/(?<=[.!?,]["”]? )(Friends|Beloved|Lover)(?=\s*$| [A-Z])/g, "");
}

/**
 * The names of the Hebrew letters, which some Bibles print as headings in poems that go through
 * the alphabet. Each translation spells them its own way.
 */
const LETTERS =
  "aleph beth? g[hiy]+mel d[ae]leth? h[ae]y? va[uv] waw za[iy]n? zayin c?heth? th?eth? [ijy]odh? joth [ck]aph kaf lame[dt]h? me[mn] nun same[ckt]h? samet a[iy]n ayin ph?ey? t?s?[sz]add?h?[ei] [ck]oth? [ckq]oph? qo(?:ph|f) res?h? s[cy]?h?i?n t[ah][auvw]+"
    .split(" ").join("|");
const LETTER_FIRST = new RegExp(`^(?:${LETTERS})[.:] `, "i"); // "Beth. Weeping..."
const LETTER_FIRST_CAPITALS = new RegExp(`^(?:${LETTERS.replace(/[a-z]/g, (c) => c.toUpperCase())})[.:,;]? `); // "BETH Weeping..."
const LETTER_LAST = new RegExp(`(?<=[.!?”’)]) (?:${LETTERS.replace(/[a-z]/g, (c) => c.toUpperCase())})\\.?$`, "i"); // the next part's heading

/** The chapters with those headings. The Latin numbering puts a psalm one chapter earlier. */
const ALPHABET_POEMS = { Ps: [9, 10, 24, 25, 33, 34, 36, 37, 110, 111, 112, 118, 119, 144, 145], Prov: [31], Lam: [1, 2, 3, 4, 5] };

function dropLetterNames(text, osis, chapter) {
  if (!ALPHABET_POEMS[osis]?.includes(chapter)) return text;
  return text
    .replace(LETTER_FIRST, "")
    .replace(LETTER_FIRST_CAPITALS, "")
    .replace(/(?<=[.!”’]) ALEPH(-BET)? /, " ") // after a psalm's title
    .replace(LETTER_LAST, "");
}

/** Takes away the capitals of a decorated first line: "NOW IT came" becomes "Now it came". */
function plainOpening(text) {
  const names = ["ADAM", "SETH", "MOAB", "SOLOMON"];
  return text.replace(/^(?:[A-Z]+,? )+(?=[A-Z]?[a-z])/, (line) =>
    line.replace(/[A-Z]+/g, (word, at) => {
      if (word === "LORD" || word === "O") return word;
      const capital = at === 0 || names.includes(word);
      return capital ? word[0] + word.slice(1).toLowerCase() : word.toLowerCase();
    }),
  );
}

/** General clean-up: drops brackets and marks but keeps the words, and tidies the spaces. */
function tidy(text) {
  return text
    .normalize("NFC")
    .replace(/[[\]{}〚〛⌞⌟¶+_]/g, " ")
    .replace(/\s*--+\s*/g, "—")
    .replace(/―/g, "—")
    .replace(/\s+/g, " ")
    .replace(/ ([,;:?!)’”]|\.(?![a-z]))/g, "$1") // but keep the space in "the .xii. disciples"
    .replace(/([a-z][,;:?!])(?=[A-Za-z])/g, "$1 ") // "destroyed,and"
    .replace(/([a-z]\.)(?=[A-Z])/g, "$1 ")
    .replace(/([(“]) /g, "$1")
    .replace(/ "$/, '"')
    .trim();
}

// ---------- Downloading ----------

const cacheArg = process.argv.indexOf("--cache");
const cache = cacheArg > 0 ? process.argv[cacheArg + 1] : undefined;

async function download(path) {
  const file = cache && join(cache, path.replace(/[/\\]/g, "_"));
  if (file && existsSync(file)) return readFileSync(file, "utf8");
  const res = await fetch(`https://raw.githubusercontent.com/${path}`);
  if (!res.ok) throw new Error(`Download failed (${res.status}): ${path}`);
  const text = await res.text();
  if (file) {
    mkdirSync(cache, { recursive: true });
    writeFileSync(file, text);
  }
  return text;
}

/** Downloads a zip from eBible.org and returns the Bible text inside it. */
async function downloadEbible(id, sha256) {
  const file = cache && join(cache, `${id}_usfx.zip`);
  let zip;
  if (file && existsSync(file)) zip = readFileSync(file);
  else {
    const res = await fetch(`https://ebible.org/Scriptures/${id}_usfx.zip`);
    if (!res.ok) throw new Error(`Download failed (${res.status}): ${id}`);
    zip = Buffer.from(await res.arrayBuffer());
    if (file) {
      mkdirSync(cache, { recursive: true });
      writeFileSync(file, zip);
    }
  }
  const found = createHash("sha256").update(zip).digest("hex");
  if (found !== sha256) {
    throw new Error(`eBible.org has changed ${id}. Check the new text and licence, then set its code to ${found}`);
  }
  return unzip(zip, `${id}_usfx.xml`);
}

/** Reads one text file out of a zip, using the list of contents at the zip's end. */
function unzip(zip, name) {
  const end = zip.lastIndexOf(Buffer.from("PK\x05\x06", "latin1"));
  let at = zip.readUInt32LE(end + 16);
  for (let left = zip.readUInt16LE(end + 10); left > 0; left--) {
    const nameLength = zip.readUInt16LE(at + 28);
    if (zip.toString("utf8", at + 46, at + 46 + nameLength) === name) {
      const start = zip.readUInt32LE(at + 42);
      const data = start + 30 + zip.readUInt16LE(start + 26) + zip.readUInt16LE(start + 28);
      const packed = zip.subarray(data, data + zip.readUInt32LE(at + 20));
      return (zip.readUInt16LE(at + 10) === 0 ? packed : inflateRawSync(packed)).toString("utf8");
    }
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  throw new Error(`${name} is not in the zip`);
}

// ---------- Reading the different formats ----------
//
// Every reader calls add(bookNumber, chapter, verse, text). bookNumber is 0 (Genesis) to 65.

const kjv = JSON.parse(readFileSync("data/kjv.json", "utf8"));
const BOOKS = kjv.books.map(({ osis, name }) => ({ osis, name }));

const USFM_IDS =
  "GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV".split(" ");

const decodeXml = (s) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

/** scrollmapper's JSON. Its book names use Roman numerals: "I Samuel". */
function readJson(source, add) {
  const special = { Psalms: "Psalm", "Revelation of John": "Revelation" };
  const numerals = { I: 1, II: 2, III: 3 };
  for (const book of JSON.parse(source).books) {
    const name = special[book.name] ?? book.name.replace(/^(I{1,3}) /, (_, n) => `${numerals[n]} `);
    const index = BOOKS.findIndex((b) => b.name === name);
    if (index < 0) continue; // Apocrypha
    for (const ch of book.chapters) for (const v of ch.verses) add(index, ch.chapter, v.verse, v.text);
  }
}

/** Zefania XML: one <VERS> element per verse. */
function readZefania(source, add) {
  let book = -1;
  let chapter = 0;
  for (const m of source.matchAll(/<BIBLEBOOK bnumber="(\d+)"|<CHAPTER cnumber="(\d+)"|<VERS vnumber="(\d+)">([^<]*)<\/VERS>/g)) {
    if (m[1]) book = Number(m[1]) - 1;
    else if (m[2]) chapter = Number(m[2]);
    else add(book, chapter, Number(m[3]), decodeXml(m[4]));
  }
}

/** USFX and OSIS mark where a verse starts and ends, with headings and footnotes in between. */
function readMilestones(source, add, { skip, inline, start, end }) {
  source = source.replace(/<!--.*?-->/gs, "");
  let at; // The verse being read: [book, chapter, verse, text]
  let skipping = []; // Open elements whose text is not scripture, such as footnotes
  const finish = () => {
    if (at) add(...at);
    at = undefined;
  };
  for (const [, closing, tag, attrs, selfClosing, text] of source.matchAll(/<(\/?)([A-Za-z]+)([^>]*?)(\/?)>|([^<]+)/g)) {
    if (text !== undefined) {
      if (at && !skipping.length) at[3] += decodeXml(text);
      continue;
    }
    const skipped = skip(tag, attrs);
    if (closing) {
      if (skipping.at(-1) === tag) skipping.pop();
    } else if (skipping.length || skipped) {
      if (!selfClosing && (skipped || skipping.at(-1) === tag)) skipping.push(tag);
    } else if (end(tag, attrs)) {
      finish();
    } else {
      const next = start(tag, attrs);
      if (next !== undefined) finish();
      if (next) at = [...next, ""];
    }
    if (at && !skipping.length && !inline.has(tag)) at[3] += " ";
  }
  finish();
}

const attribute = (attrs, name) => attrs.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];

function readUsfx(source, add) {
  let book = -1;
  let chapter = 0;
  // Paragraph styles for titles, introductions, cross-references and speakers' names.
  const headingStyle = /^(mt|mte|ms|mr|r|sr|is|ip|ili|sp|qa|rem|cl|cp)\d*$/;
  readMilestones(source, add, {
    skip: (tag, attrs) =>
      ["f", "x", "s", "id", "h", "toc", "cl", "cp", "vp", "rem", "fig", "languageCode"].includes(tag) ||
      (tag === "p" && headingStyle.test(attribute(attrs, "sfm") ?? "")),
    inline: new Set(["w", "f", "x", "wj", "add", "qs", "k", "bk", "it", "vp", "nd", "ref"]),
    start: (tag, attrs) => {
      if (tag === "book") {
        book = USFM_IDS.indexOf(attribute(attrs, "id"));
        chapter = 0;
        return null;
      }
      if (tag === "c") {
        chapter = Number(attribute(attrs, "id"));
        return null;
      }
      // A joined verse such as "15-16" goes in at its first number.
      if (tag === "v") return book < 0 ? null : [book, chapter, parseInt(attribute(attrs, "id"), 10)];
    },
    end: (tag) => tag === "ve",
  });
}

function readOsis(source, add) {
  readMilestones(source, add, {
    skip: (tag) => ["title", "note", "reference", "description", "header"].includes(tag),
    inline: new Set(["divineName", "note", "hi", "seg", "reference", "q"]),
    start: (tag, attrs) => {
      const id = tag === "verse" && attribute(attrs, "sID");
      if (!id) return undefined;
      const [osis, chapter, verse] = id.split(".");
      const book = BOOKS.findIndex((b) => b.osis === osis);
      return book < 0 ? null : [book, Number(chapter), parseInt(verse, 10)];
    },
    end: (tag, attrs) => tag === "verse" && attribute(attrs, "eID") !== undefined,
  });
}

/** One verse per line, matched to a second file that names each line. New Testament only. */
async function readEbibleNt(source, add) {
  const refs = (await download(`${EBIBLE}/metadata/vref.txt`)).split(/\r?\n/);
  source.split(/\r?\n/).forEach((text, i) => {
    const [, id, chapter, verse] = refs[i]?.match(/^(\w{3}) (\d+):(\d+)$/) ?? [];
    const book = USFM_IDS.indexOf(id);
    if (book >= 39 && text) add(book, Number(chapter), Number(verse), text);
  });
}

const READERS = {
  json: [(f) => `${SCROLLMAPPER}/${f}.json`, readJson, "github.com/scrollmapper/bible_databases"],
  usfx: [(f) => `${OPEN_BIBLES}/${f}.usfx.xml`, readUsfx, "github.com/seven1m/open-bibles"],
  osis: [(f) => `${OPEN_BIBLES}/${f}.osis.xml`, readOsis, "github.com/seven1m/open-bibles"],
  zefania: [(f) => `${OPEN_BIBLES}/${f}.zefania.xml`, readZefania, "github.com/seven1m/open-bibles"],
  ebible: [undefined, readUsfx, "ebible.org"],
  "ebible-nt": [(f) => `${EBIBLE}/corpus/${f}.txt`, readEbibleNt, "github.com/BibleNLP/ebible"],
};

// ---------- Building ----------

async function build(spec) {
  const [format, file, sha256] = spec.from;
  const [path, read] = READERS[format];
  const fixes = (FIXES[spec.id] ?? []).map(([ref, find, put]) => ({ ref, find, put, used: false }));
  const clean = CLEAN[spec.id] ?? ((t) => t);

  const chapters = BOOKS.map(() => []);
  const source = format === "ebible" ? await downloadEbible(file, sha256) : await download(path(file));
  await read(source, (book, chapter, verse, raw) => {
    const ref = `${BOOKS[book].osis} ${chapter}:${verse}`;
    let text = raw;
    verse = RENUMBER[spec.id]?.[ref] ?? verse;
    for (const fix of fixes) {
      if (fix.ref !== ref) continue;
      fix.used = true;
      const fixed = text.replace(fix.find, fix.put);
      if (fixed === text) throw new Error(`${spec.id} ${ref}: the correction no longer matches: ${text}`);
      text = fixed;
    }
    const verses = (chapters[book][chapter - 1] ??= []);
    if (verses[verse - 1]) throw new Error(`${spec.id} ${ref} appears twice`);
    text = dropLetterNames(tidy(clean(text)), BOOKS[book].osis, chapter);
    if (spec.id === "JPS" && chapter === 1 && verse === 1) text = plainOpening(text);
    verses[verse - 1] = text;
  });
  const unused = fixes.find((f) => !f.used);
  if (unused) throw new Error(`${spec.id} ${unused.ref}: verse to correct was not found`);

  const books = [];
  BOOKS.forEach(({ osis, name }, i) => {
    const filled = Array.from(chapters[i], (verses) => {
      const list = Array.from(verses ?? [], (t) => t ?? "");
      while (list.length && !list.at(-1)) list.pop();
      return list;
    });
    while (filled.length && !filled.at(-1).length) filled.pop();
    if (filled.length) books.push({ osis, name, chapters: filled });
  });
  return { id: spec.id, name: spec.name, books };
}

function scopeOf(books) {
  const nt = new Set(BOOKS.slice(39).map((b) => b.osis));
  const newCount = books.filter((b) => nt.has(b.osis)).length;
  const oldCount = books.length - newCount;
  if (oldCount === 39 && newCount === 27) return "full";
  if (oldCount === 0 && newCount === 27) return "nt";
  if (oldCount === 39 && newCount === 0) return "ot";
  return "partial";
}

/** In the Latin numbering, Psalm 22 (not 23) is "The Lord is my shepherd". */
function usesVulgatePsalms(books) {
  const psalms = books.find((b) => b.osis === "Ps")?.chapters;
  return !!psalms && /want|lacking|faile/i.test(psalms[21]?.[0] ?? "") && !/forsaken|left me/i.test(psalms[21][0]);
}

const OUT = join("data", "bibles");
const files = new Map(); // Written all together at the end, so a failed build changes nothing.
const index = [
  {
    id: "KJV", name: "King James Version", group: "classic", scope: "full",
    licence: "Public domain (in the UK, rights are held by the Crown)",
    credit: "King James Version (1769)",
    source: "github.com/scrollmapper/bible_databases",
  },
];
for (const spec of BIBLES) {
  if (SWITCHED_OFF.includes(spec.id)) continue;
  const bible = await build(spec);
  const zipped = gzipSync(JSON.stringify(bible), { level: 9 });
  zipped[9] = 255; // Which system made the file: "unknown", so every computer writes the same bytes.
  files.set(`${spec.id.toLowerCase()}.json.gz`, zipped);

  const { from, id, name, group, note, licence, credit } = spec;
  index.push({
    id, name, group, scope: scopeOf(bible.books), licence, credit,
    source: READERS[from[0]][2],
    ...(note && { note }),
    ...(usesVulgatePsalms(bible.books) && { psalms: "vulgate" }),
  });
  const count = bible.books.flatMap((b) => b.chapters.flat()).filter(Boolean).length;
  console.log(`${id.padEnd(10)} ${index.at(-1).scope.padEnd(8)} ${String(count).padStart(6)} verses ${(zipped.length / 1024).toFixed(0).padStart(6)} KB`);
}
files.set("index.json", JSON.stringify(index, null, 2) + "\n");

mkdirSync(OUT, { recursive: true });
for (const old of readdirSync(OUT)) if (!files.has(old)) rmSync(join(OUT, old));
for (const [name, content] of files) writeFileSync(join(OUT, name), content);
