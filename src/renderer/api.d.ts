// Types for window.api (see src/main/preload.ts).

export interface VerseRef { book: string; chapter: number; verse: number }
export interface Verse { ref: VerseRef; label: string; text: string; translation: string }
export interface Slide { label: string; verses: Verse[]; screen: number; screens: number }
export interface MoveCommand { direction: "next" | "previous"; count: number }
export interface SearchResult { matched: string; verses: Verse[] }
/** One Bible to choose from (see src/main/bible.ts). */
export interface TranslationInfo {
  id: string;
  name: string;
  group: "modern" | "classic";
  scope: "full" | "nt" | "ot" | "partial";
  licence: string;
  credit: string;
  source: string;
  note?: string;
}
/** `notice` tells the operator when the TV could not switch too. */
export interface TranslationChange { translation: TranslationInfo; notice: string }
export interface DisplayInfo { id: number; label: string; isPrimary: boolean; inUse: boolean }
export interface DisplayState { displays: DisplayInfo[]; outputOpen: boolean }
export interface Settings {
  translationId: string;
  background: string;
  customBackgroundPath?: string;
  customBackgroundUrl?: string;
  outputDisplayId?: number;
  textScale: number;
  textPosition: "middle" | "lower";
  micId?: string;
  autoShow: boolean;
}

export interface Heard { text: string; isFinal: boolean }
export interface SpeechStatus { state: "off" | "starting" | "listening" | "error"; message?: string }

export interface Api {
  search(text: string): Promise<SearchResult[]>;
  missing(text: string): Promise<string[]>;
  /** Reads "next four verses" and the like. Null when the text is not a command. */
  command(text: string): Promise<MoveCommand | null>;
  translation(): Promise<TranslationInfo>;
  translations(): Promise<TranslationInfo[]>;
  setTranslation(id: string): Promise<void>;
  /** Puts these verses on the TV together, split over several screens if they are long. */
  show(verses: Verse[]): Promise<void>;
  /** Moves the TV on or back. `from` is where to count from when nothing is showing. */
  move(direction: "next" | "previous", count: number, from?: VerseRef): Promise<void>;
  clear(): Promise<void>;
  getSettings(): Promise<Settings>;
  updateSettings(patch: Partial<Settings>): Promise<Settings>;
  importBackground(): Promise<Settings | null>;
  listDisplays(): Promise<DisplayState>;
  openOutput(displayId: number | null): Promise<void>;
  closeOutput(): Promise<void>;
  onShow(fn: (slide: Slide) => void): () => void;
  onClear(fn: () => void): () => void;
  onStyle(fn: (style: Settings) => void): () => void;
  onTranslation(fn: (change: TranslationChange) => void): () => void;
  onDisplays(fn: (state: DisplayState) => void): () => void;
  startSpeech(): Promise<void>;
  stopSpeech(): Promise<void>;
  sendAudio(samples: Float32Array): void;
  onHeard(fn: (heard: Heard) => void): () => void;
  onSpeechStatus(fn: (status: SpeechStatus) => void): () => void;
}

declare global {
  interface Window { api: Api }
}
