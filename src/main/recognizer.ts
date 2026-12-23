// Turns sound into text, offline, with sherpa-onnx (Apache-2.0).
// Used by the speech worker in the app, and directly by the tests.

import { join, relative } from "node:path";

export const SAMPLE_RATE = 16000;

// The parts of sherpa-onnx-node that we use.
interface Stream {
  acceptWaveform(audio: { samples: Float32Array; sampleRate: number }): void;
}
interface VoiceDetector {
  acceptWaveform(samples: Float32Array): void;
  isDetected(): boolean;
  clear(): void;
}
interface OnlineRecognizer {
  createStream(): Stream;
  isReady(stream: Stream): boolean;
  decode(stream: Stream): void;
  isEndpoint(stream: Stream): boolean;
  reset(stream: Stream): void;
  getResult(stream: Stream): { text: string };
}

// When a phrase is finished, in seconds of quiet. Someone who talks on without a real pause is
// split at the next short breath after 6 seconds.
const PAUSE = 0.7;
const LONG_PHRASE = 6;
const SHORT_BREATH = 0.2;

/** "Turn to John three, sixteen." -> "turn to john three sixteen" */
export function plainWords(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9': ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export class Recognizer {
  private readonly recognizer: OnlineRecognizer;
  private readonly stream: Stream;
  private readonly voice: VoiceDetector;
  private lastText = "";
  /** How long someone has been speaking in this phrase, and how long it has been quiet since. */
  private speakingSeconds = 0;
  private quietSeconds = 0;

  /** `onText` gets the words so far while someone speaks, then the finished phrase once (isFinal). */
  constructor(modelDir: string, private readonly onText: (text: string, isFinal: boolean) => void) {
    // Loaded here, not at the top, so that a problem with it can be reported to the operator.
    const { OnlineRecognizer, Vad } = require("sherpa-onnx-node") as {
      OnlineRecognizer: new (config: unknown) => OnlineRecognizer;
      Vad: new (config: unknown, bufferSeconds: number) => VoiceDetector;
    };
    this.recognizer = new OnlineRecognizer({
      featConfig: { sampleRate: SAMPLE_RATE, featureDim: 80 },
      modelConfig: {
        transducer: {
          encoder: join(modelDir, "encoder.onnx"),
          decoder: join(modelDir, "decoder.onnx"),
          joiner: join(modelDir, "joiner.onnx"),
        },
        tokens: join(modelDir, "tokens.txt"),
        modelingUnit: "bpe",
        // Relative, because this one file fails to open if the path has letters like "é" in it.
        bpeVocab: relative(process.cwd(), join(modelDir, "bpe.vocab")),
        numThreads: 1,
        provider: "cpu",
      },
      // This search method is the one that can listen out for Bible book names (hotwords.txt).
      decodingMethod: "modified_beam_search",
      maxActivePaths: 16,
      hotwordsFile: join(modelDir, "hotwords.txt"),
      hotwordsScore: 1.5,
      // A safety net for when music or noise hides the pauses from the voice detector.
      enableEndpoint: true,
      rule1MinTrailingSilence: 2.4, // silence with nothing said
      rule2MinTrailingSilence: 0.8, // silence after words
      rule3MinUtteranceLength: 20, // however long the phrase
    });
    this.stream = this.recognizer.createStream();
    // A small second model that only answers "is someone speaking right now?".
    this.voice = new Vad(
      {
        sileroVad: {
          model: join(modelDir, "silero_vad.onnx"),
          threshold: 0.5,
          minSpeechDuration: 0.1,
          minSilenceDuration: SHORT_BREATH,
          maxSpeechDuration: 20,
          windowSize: 512,
        },
        sampleRate: SAMPLE_RATE,
        numThreads: 1,
        provider: "cpu",
      },
      30,
    );
  }

  /** Give it the next bit of sound: 16 kHz, one channel, values from -1 to 1. */
  feed(samples: Float32Array): void {
    this.decode(samples);

    this.voice.acceptWaveform(samples);
    this.voice.clear(); // we only need the yes/no answer, not its copy of the sound
    const seconds = samples.length / SAMPLE_RATE;
    if (this.voice.isDetected()) {
      this.speakingSeconds += seconds;
      this.quietSeconds = 0;
    } else {
      // The detector waits for a short breath before it says "no", so count that too.
      this.quietSeconds = (this.quietSeconds || SHORT_BREATH) + seconds;
    }

    const enough = this.speakingSeconds > LONG_PHRASE ? SHORT_BREATH : PAUSE;
    if (this.speakingSeconds > 0 && this.quietSeconds > enough) {
      // The recogniser works in steps of 1.3 seconds. Fill the step up with silence, so the
      // last words come out now instead of up to 1.3 seconds later.
      this.decode(new Float32Array(1.3 * SAMPLE_RATE));
      this.finishPhrase();
    } else if (this.recognizer.isEndpoint(this.stream) && !this.justStarted()) {
      this.finishPhrase();
    } else {
      const text = this.text();
      if (text !== this.lastText && this.speakingSeconds > 0) this.onText(text, false);
      this.lastText = text;
    }
  }

  /**
   * True in the first seconds of a phrase. The recogniser's own idea of a pause lags behind, so
   * it can still be reacting to the quiet before the phrase, and would cut "go to" into "g", "o to".
   */
  private justStarted(): boolean {
    return this.speakingSeconds > 0 && this.speakingSeconds < LONG_PHRASE;
  }

  private decode(samples: Float32Array): void {
    this.stream.acceptWaveform({ samples, sampleRate: SAMPLE_RATE });
    while (this.recognizer.isReady(this.stream)) this.recognizer.decode(this.stream);
  }

  private text(): string {
    return plainWords(this.recognizer.getResult(this.stream).text);
  }

  private finishPhrase(): void {
    const text = this.text();
    // With no voice heard, any words are the recogniser guessing at a cough or a door.
    if (text && this.speakingSeconds > 0) this.onText(text, true);
    this.recognizer.reset(this.stream);
    this.lastText = "";
    this.speakingSeconds = this.quietSeconds = 0;
  }
}
