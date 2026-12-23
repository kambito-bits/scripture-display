// Tests that the recogniser hears short recordings correctly. Needs the speech model: npm run model
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Recognizer, SAMPLE_RATE, plainWords } from "../src/main/recognizer";

const root = join(__dirname, "..", "..");
const model = join(root, "models", "speech");
const skip = existsSync(join(model, "complete")) ? false : "the speech model is not downloaded (npm run model)";

/** The sound in a 16-bit WAV file, after its 44-byte header. */
function recording(name: string): Float32Array {
  const file = readFileSync(join(root, "test", "speech", `${name}.wav`));
  return Float32Array.from({ length: (file.length - 44) / 2 }, (_, i) => file.readInt16LE(44 + i * 2) / 32768);
}

const silence = (seconds: number) => new Float32Array(seconds * SAMPLE_RATE);

/** Plays the sounds to the recogniser in 0.1 second pieces, like the microphone does. */
function hear(recognizer: Recognizer, ...sounds: Float32Array[]) {
  for (const sound of sounds) {
    for (let i = 0; i < sound.length; i += 1600) recognizer.feed(sound.slice(i, i + 1600));
  }
}

test("recognised text becomes plain words", () => {
  assert.equal(plainWords("Turn to John three, sixteen."), "turn to john three sixteen");
  assert.equal(plainWords(" Verse twenty-one… "), "verse twenty one");
});

test("hears each phrase once, one after the other", { skip }, () => {
  const finished: string[] = [];
  let partials = 0;
  const recognizer = new Recognizer(model, (text, isFinal) => {
    if (isFinal) finished.push(text);
    else partials++;
  });

  hear(recognizer, silence(1), recording("john-3-16"), silence(1.5));
  assert.deepEqual(finished, ["turn with me to john chapter three verse sixteen"]);
  assert.ok(partials > 0, "text should also arrive while someone is still speaking");

  hear(recognizer, recording("next-verse"), silence(1.5), recording("next-four-verses"), silence(1.5));
  assert.deepEqual(finished.slice(1), ["next verse", "go to the next four verses"]);

  hear(recognizer, recording("romans-8-28"), silence(1), silence(5));
  assert.deepEqual(finished.slice(3), ["romans eight twenty eight"]);
});

test("someone who never pauses is still split into phrases", { skip }, () => {
  const finished: string[] = [];
  const recognizer = new Recognizer(model, (text, isFinal) => isFinal && finished.push(text));
  // 16 seconds of talk with only 0.4 second breaths.
  for (let i = 0; i < 6; i++) hear(recognizer, recording("john-3-16").slice(0, 2.6 * SAMPLE_RATE), silence(0.4));
  assert.ok(finished.length >= 2, `got ${finished.length} phrases`);
});

test("the first word is not cut off, however long it was quiet before", { skip }, () => {
  const finished: string[] = [];
  const recognizer = new Recognizer(model, (text, isFinal) => isFinal && finished.push(text));
  // At some lengths of quiet, the recogniser used to end the phrase just as it began: "n", "next verse".
  const quiet = Array.from({ length: 40 }, (_, i) => 1.9 + i / 10);
  for (const seconds of quiet) hear(recognizer, silence(seconds), recording("next-verse"), silence(1.8));
  assert.deepEqual(finished, quiet.map(() => "next verse"));
});
