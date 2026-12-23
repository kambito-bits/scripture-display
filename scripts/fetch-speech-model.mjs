// Downloads the two speech models into models/speech/: one turns speech into text, and a tiny
// one ("Silero VAD") tells when somebody is speaking.
// The app works offline afterwards: the models are packed into the installer.
//
// Usage:  npm run model     (does nothing if they are already there)

import { createHash } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { extract } from "tar-stream";
import unbzip2 from "unbzip2-stream";

const NAME = "sherpa-onnx-streaming-zipformer-en-kroko-2025-08-06";
const RELEASE = "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models";
const MODEL = { file: `${NAME}.tar.bz2`, sha256: "c8676e5ff9ac2a85296e53ee0fd4d5fb1db6770e7a7647166eeafe349ade6834" };
const VOICE = { file: "silero_vad.onnx", sha256: "9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6" };
const WANTED = ["encoder.onnx", "decoder.onnx", "joiner.onnx", "tokens.txt"];

const DIR = join("models", "speech");
const PARTIAL = join("models", "speech-partial");
const MARKER = "complete"; // says which models are in the folder

const VERSION = MODEL.sha256 + VOICE.sha256;

const LICENCE = `Speech model: Kroko ASR community model (English, 2025-08-06) by Banafo / Kroko.ai
https://huggingface.co/Banafo/Kroko-ASR
Licence: Creative Commons Attribution-ShareAlike (CC BY-SA), as stated on that page
The model files are unchanged. bpe.vocab and hotwords.txt were made for this app.

Voice detector: Silero VAD (silero_vad.onnx), https://github.com/snakers4/silero-vad
Licence: MIT, Copyright (c) 2020-present Silero Team

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;

async function download({ file, sha256 }) {
  const res = await fetch(`${RELEASE}/${file}`);
  if (!res.ok) throw new Error(`Download failed: ${res.status} ${file}`);
  const data = Buffer.from(await res.arrayBuffer());
  const hash = createHash("sha256").update(data).digest("hex");
  if (hash !== sha256) throw new Error(`${file} is not the expected file (SHA-256 ${hash}).`);
  return data;
}

async function fetchModels() {
  console.log("Downloading the speech model (55 MB)...");
  const [archive, voice] = [await download(MODEL), await download(VOICE)];

  console.log("Unpacking...");
  rmSync(PARTIAL, { recursive: true, force: true });
  mkdirSync(PARTIAL, { recursive: true });
  // Unpacked in JavaScript because the "tar" on some Windows machines cannot read .bz2 files.
  const files = extract();
  files.on("entry", (header, stream, next) => {
    const file = WANTED.find((name) => header.name === `${NAME}/${name}`);
    const done = file ? pipeline(stream, createWriteStream(join(PARTIAL, file))) : (stream.resume(), Promise.resolve());
    done.then(() => next(), next);
  });
  await pipeline(Readable.from([archive]), unbzip2(), files);
  for (const name of WANTED) if (!existsSync(join(PARTIAL, name))) throw new Error(`${name} was not in the archive.`);
  writeFileSync(join(PARTIAL, VOICE.file), voice);
  writeFileSync(join(PARTIAL, MARKER), VERSION);

  rmSync(DIR, { recursive: true, force: true });
  renameSync(PARTIAL, DIR);
}

/**
 * The word pieces the model knows, with a score for each. The recogniser needs it to split the
 * phrases below into pieces. The model comes without scores, but lists its pieces from most to
 * least common, so the position is a good enough score.
 */
function wordPieces() {
  const lines = readFileSync(join(DIR, "tokens.txt"), "utf8").trimEnd().split("\n");
  return lines.map((line) => {
    const [, piece, id] = line.match(/^(.*) (\d+)$/);
    const score = piece.startsWith("<") ? 0 : -3 - 1.2 * Math.log(Number(id));
    return `${piece}\t${score.toFixed(3)}`;
  });
}

/** Phrases the recogniser should listen out for. Without these it rarely spells a hard book name. */
function hotwords() {
  const books = [
    "Genesis", "Exodus", "Leviticus", "Numbers", "Deuteronomy", "Joshua", "Judges", "Ruth", "Samuel", "Kings",
    "Chronicles", "Ezra", "Nehemiah", "Esther", "Job", "Psalm", "Psalms", "Proverbs", "Ecclesiastes",
    "Song of Solomon", "Isaiah", "Jeremiah", "Lamentations", "Ezekiel", "Daniel", "Hosea", "Joel", "Amos",
    "Obadiah", "Jonah", "Micah", "Nahum", "Habakkuk", "Zephaniah", "Haggai", "Zechariah", "Malachi", "Matthew",
    "Mark", "Luke", "John", "Acts", "Romans", "Corinthians", "Galatians", "Ephesians", "Philippians", "Colossians",
    "Thessalonians", "Timothy", "Titus", "Philemon", "Hebrews", "James", "Peter", "Jude", "Revelation",
  ];
  // Ordinary words and names: only listened for when a number follows ("Mark two"), not on their own.
  const everyday = ["Numbers", "Judges", "Ruth", "Kings", "Job", "Mark", "Acts", "Peter", "John", "James", "Daniel", "Matthew"];
  const numbered = ["Samuel", "Kings", "Chronicles", "Corinthians", "Thessalonians", "Timothy", "Peter", "John"];
  const small = ["two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
  const large = [
    "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen",
    "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety",
  ];

  const list = ["Third John", "Psalm one hundred", "Psalms one hundred"];
  for (const book of books) {
    if (!everyday.includes(book)) list.push(book);
    if (numbered.includes(book)) list.push(`First ${book}`, `Second ${book}`);
    for (const word of ["one", ...small, ...large, "chapter", "verse"]) list.push(`${book} ${word}`);
  }
  const commands = ["next verse", "next verses", "previous verse", "last verse", "go back a verse", "go back one verse", "chapter", "verse"];
  for (const direction of ["next", "previous", "last", "go back"]) {
    for (const n of [...small, ...large]) commands.push(`${direction} ${n} verses`);
  }
  // The model writes capitals at the start of a sentence, so list both spellings.
  for (const phrase of commands) list.push(phrase, phrase[0].toUpperCase() + phrase.slice(1));
  return list;
}

const marker = join(DIR, MARKER);
if (existsSync(marker) && readFileSync(marker, "utf8") === VERSION) console.log("The speech model is already here.");
else await fetchModels();

// Quick to make, so always rewritten: a change to the lists above takes effect straight away.
writeFileSync(join(DIR, "bpe.vocab"), wordPieces().join("\n") + "\n");
writeFileSync(join(DIR, "hotwords.txt"), hotwords().join("\n") + "\n");
writeFileSync(join(DIR, "LICENCE.txt"), LICENCE);
