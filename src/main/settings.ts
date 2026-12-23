// Remembers the operator's choices between runs, in a small JSON file.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export interface Settings {
  /** Which Bible translation to use, e.g. "KJV". */
  translationId: string;
  /** Which built-in background, or "custom" for an imported file. */
  background: string;
  /** Full path of an imported image or video, when background is "custom". */
  customBackgroundPath?: string;
  /** The display (screen) id the verse window last used. */
  outputDisplayId?: number;
  /** Text size multiplier, 0.6 to 1.6. */
  textScale: number;
  /** Where the verse sits on screen. */
  textPosition: "middle" | "lower";
  /** The microphone the operator chose. Not set means the Windows default. */
  micId?: string;
  /** Put references heard on the microphone on the TV without waiting for the operator. */
  autoShow: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  translationId: "KJV",
  background: "dawn",
  textScale: 1,
  textPosition: "middle",
  autoShow: false,
};

export class SettingsStore {
  private value: Settings;

  constructor(private readonly file: string) {
    this.value = { ...DEFAULT_SETTINGS };
    try {
      this.value = { ...DEFAULT_SETTINGS, ...JSON.parse(readFileSync(file, "utf8")) };
    } catch {
      // First run, or the file is unreadable: use the defaults.
    }
  }

  get(): Settings {
    return { ...this.value };
  }

  update(patch: Partial<Settings>): Settings {
    this.value = { ...this.value, ...patch };
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file, JSON.stringify(this.value, null, 2));
    return this.get();
  }
}
