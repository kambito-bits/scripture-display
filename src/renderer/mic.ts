// Records the microphone and sends the sound to the main process. Nothing is saved.

const SAMPLE_RATE = 16000; // what the recogniser expects

let stream: MediaStream | null = null;
let context: AudioContext | null = null;
/** Goes up on every start and stop, so a start that was overtaken by a stop can tell. */
let turn = 0;

/** Turns the microphone on. With no id, or if that one is unplugged, uses the Windows default. */
export async function startMic(deviceId?: string, onLost?: () => void): Promise<void> {
  stopMic();
  const mine = turn;
  const mic = await navigator.mediaDevices.getUserMedia({
    // The browser's own clean-up (noise, echo, volume) stays on: it made no difference to accuracy
    // in tests, and evens out a quiet microphone.
    audio: { deviceId: deviceId ? { ideal: deviceId } : undefined, channelCount: 1 },
  });
  if (mine !== turn) {
    mic.getTracks().forEach((track) => track.stop());
    return;
  }
  stream = mic;
  // The browser converts the microphone's own rate to ours, and mixes it to one channel.
  const audio = new AudioContext({ sampleRate: SAMPLE_RATE });
  context = audio;
  await audio.audioWorklet.addModule("mic-worklet.js");
  if (mine !== turn) return;
  const node = new AudioWorkletNode(audio, "mic", { numberOfOutputs: 0, channelCount: 1, channelCountMode: "explicit" });
  node.port.onmessage = (e) => {
    if (mine === turn) window.api.sendAudio(e.data as Float32Array);
  };
  audio.createMediaStreamSource(mic).connect(node);
  // "ended" only fires when the microphone goes away, not when stopMic() is called.
  mic.getAudioTracks()[0].addEventListener("ended", () => {
    if (mine === turn) onLost?.();
  });
}

/** Turns the microphone off. Windows' own "microphone in use" sign goes away too. */
export function stopMic(): void {
  turn++;
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
  context?.close();
  context = null;
}

/** The microphones that are plugged in. */
export async function listMics(): Promise<{ id: string; label: string }[]> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter((d) => d.kind === "audioinput" && d.deviceId !== "default" && d.deviceId !== "communications")
    .map((d, i) => ({ id: d.deviceId, label: d.label || `Microphone ${i + 1}` }));
}
