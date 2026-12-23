// Runs on the browser's audio thread: collects the microphone sound into 0.1 second pieces.

// TypeScript does not know the audio thread's own names, so describe the two we use.
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void;

const PIECE = 1600; // 0.1 seconds at 16,000 samples a second

registerProcessor(
  "mic",
  class extends AudioWorkletProcessor {
    private piece = new Float32Array(PIECE);
    private filled = 0;

    process(inputs: Float32Array[][]): boolean {
      const channel = inputs[0]?.[0]; // empty while the microphone is not connected
      for (const sample of channel ?? []) {
        this.piece[this.filled++] = sample;
        if (this.filled === PIECE) {
          this.port.postMessage(this.piece);
          this.filled = 0;
        }
      }
      return true; // keep running
    }
  },
);

export {};
