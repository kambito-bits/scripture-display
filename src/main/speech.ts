// Starts and stops the speech worker and passes sound to it. Nothing is saved to disk.

import { utilityProcess, UtilityProcess } from "electron";
import { existsSync } from "node:fs";
import { join } from "node:path";

export interface SpeechStatus {
  state: "off" | "starting" | "listening" | "error";
  message?: string;
}

type WorkerMessage = { ready: true } | { text: string; isFinal: boolean };

export class SpeechListener {
  private worker: UtilityProcess | null = null;
  private status: SpeechStatus = { state: "off" };

  constructor(
    private readonly modelDir: string,
    private readonly onText: (text: string, isFinal: boolean) => void,
    private readonly onStatus: (status: SpeechStatus) => void,
  ) {}

  private setStatus(status: SpeechStatus): void {
    this.status = status;
    this.onStatus(status);
  }

  start(): void {
    if (this.worker) {
      this.onStatus(this.status); // already running
      return;
    }
    if (!existsSync(join(this.modelDir, "encoder.onnx"))) {
      this.setStatus({
        state: "error",
        message: "The speech files are missing. Please install Scripture Display again.",
      });
      return;
    }
    this.setStatus({ state: "starting" });

    const worker = utilityProcess.fork(join(__dirname, "speech-worker.js"), [this.modelDir], {
      serviceName: "Scripture Display speech",
      cwd: this.modelDir, // see bpeVocab in recognizer.ts
    });
    this.worker = worker;
    // "worker !== this.worker" means it was stopped: ignore anything it still sends.
    worker.on("message", (message: WorkerMessage) => {
      if (worker !== this.worker) return;
      if ("ready" in message) this.setStatus({ state: "listening" });
      else this.onText(message.text, message.isFinal);
    });
    worker.on("exit", () => {
      if (worker !== this.worker) return;
      this.worker = null;
      this.setStatus({
        state: "error",
        message: "Listening stopped unexpectedly. Press Start listening to try again.",
      });
    });
  }

  stop(): void {
    const worker = this.worker;
    this.worker = null;
    worker?.kill();
    this.setStatus({ state: "off" });
  }

  /** The next bit of microphone sound: 16 kHz, one channel. Ignored when not listening. */
  feed(samples: Float32Array): void {
    this.worker?.postMessage(samples);
  }
}
