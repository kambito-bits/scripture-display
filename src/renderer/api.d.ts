// Types for window.api (see src/main/preload.ts).

export interface VerseRef { book: string; chapter: number; verse: number }
export interface Verse { ref: VerseRef; label: string; text: string; translation: string }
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
}

export interface Api {
  search(text: string): Promise<SearchResult[]>;
  neighbour(ref: VerseRef, direction: "next" | "previous"): Promise<Verse | null>;
  missing(text: string): Promise<string[]>;
  translation(): Promise<TranslationInfo>;
  translations(): Promise<TranslationInfo[]>;
  setTranslation(id: string): Promise<void>;
  show(verse: Verse): Promise<void>;
  clear(): Promise<void>;
  getSettings(): Promise<Settings>;
  updateSettings(patch: Partial<Settings>): Promise<Settings>;
  importBackground(): Promise<Settings | null>;
  listDisplays(): Promise<DisplayState>;
  openOutput(displayId: number | null): Promise<void>;
  closeOutput(): Promise<void>;
  onShow(fn: (verse: Verse) => void): () => void;
  onClear(fn: () => void): () => void;
  onStyle(fn: (style: Settings) => void): () => void;
  onTranslation(fn: (change: TranslationChange) => void): () => void;
  onDisplays(fn: (state: DisplayState) => void): () => void;
}

declare global {
  interface Window { api: Api }
}
