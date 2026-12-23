// Runs the recogniser in its own process, so listening never slows down the windows.
// Started by speech.ts. Receives sound, sends back text.

import { Recognizer } from "./recognizer";

const recognizer = new Recognizer(process.argv[2], (text, isFinal) => {
  process.parentPort.postMessage({ text, isFinal });
});
process.parentPort.on("message", (e) => recognizer.feed(e.data as Float32Array));
process.parentPort.postMessage({ ready: true });
