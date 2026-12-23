// Checks that a packaged app (release/*-unpacked) contains working speech recognition: runs the
// packaged program itself, with its own files, on a test recording.
//
// Usage:  npm run check:packaged     (after npm run dist)

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (!process.versions.electron) {
  // Started by npm: find the packaged program and run this same file inside it.
  const folder = readdirSync("release").find((name) => name.endsWith("-unpacked"));
  if (!folder) throw new Error("No packaged app in release/. Run npm run dist first.");
  const program = ["Scripture Display.exe", "scripture-display"]
    .map((name) => resolve("release", folder, name))
    .find((path) => existsSync(path));
  const result = spawnSync(program, [fileURLToPath(import.meta.url)], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
    encoding: "utf8",
  });
  console.log(result.stdout, result.stderr);
  if (result.error) throw result.error;
  process.exit(result.status ?? 1);
}

// Now running inside the packaged program.
const require = createRequire(import.meta.url);
const { Recognizer } = require(join(process.resourcesPath, "app.asar", "dist", "src", "main", "recognizer.js"));
const heard = [];
const recognizer = new Recognizer(join(process.resourcesPath, "models", "speech"), (text, isFinal) => isFinal && heard.push(text));
const wav = readFileSync("test/speech/john-3-16.wav");
const sound = Float32Array.from({ length: (wav.length - 44) / 2 }, (_, i) => wav.readInt16LE(44 + i * 2) / 32768);
recognizer.feed(new Float32Array(16000));
for (let i = 0; i < sound.length; i += 1600) recognizer.feed(sound.slice(i, i + 1600));
for (let i = 0; i < 10; i++) recognizer.feed(new Float32Array(1600));

console.log("The packaged app heard:", heard);
if (heard.join() !== "turn with me to john chapter three verse sixteen") process.exit(1);
