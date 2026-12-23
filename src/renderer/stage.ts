// Shared code that draws verses onto a "stage" element.
// Used by the TV window and by the preview in the control window.
import type { Slide } from "./api";

export interface StageStyle {
  background: string;
  customBackgroundUrl?: string;
  textScale: number;
  textPosition: "middle" | "lower";
}

export const BACKGROUNDS = [
  { id: "dawn", name: "Dawn" },
  { id: "ocean", name: "Ocean" },
  { id: "forest", name: "Forest" },
  { id: "night", name: "Night sky" },
  { id: "desert", name: "Desert" },
  { id: "plain", name: "Plain" },
];

const VIDEO = /\.(mp4|webm|mov)$/i;

/** Builds the stage's inner parts once. */
export function setupStage(stage: HTMLElement): void {
  stage.classList.add("stage");
  stage.innerHTML = `
    <div class="bg"></div>
    <img class="bg-media bg-image" alt="" />
    <video class="bg-media bg-video" muted loop autoplay playsinline></video>
    <div class="shade"></div>
    <div class="verse"><div class="verse-text"></div><div class="verse-ref"></div></div>`;
}

let currentScale = 1;

export function applyStyle(stage: HTMLElement, style: StageStyle): void {
  for (const b of BACKGROUNDS) stage.classList.toggle(`bg-${b.id}`, style.background === b.id);
  const custom = style.background === "custom" && !!style.customBackgroundUrl;
  stage.classList.toggle("custom", custom);
  stage.classList.toggle("lower", style.textPosition === "lower");

  const img = stage.querySelector<HTMLImageElement>(".bg-image")!;
  const video = stage.querySelector<HTMLVideoElement>(".bg-video")!;
  if (custom && VIDEO.test(style.customBackgroundUrl!)) {
    img.style.display = "none";
    video.style.display = "";
    if (video.src !== style.customBackgroundUrl) {
      video.src = style.customBackgroundUrl!;
      video.play().catch(() => undefined);
    }
  } else if (custom) {
    video.style.display = "none";
    video.removeAttribute("src");
    img.style.display = "";
    img.src = style.customBackgroundUrl!;
  } else {
    video.removeAttribute("src");
  }

  currentScale = style.textScale || 1;
  fitText(stage);
}

/** Picks a font size from the length of the text, then shrinks until it fits. */
export function fitText(stage: HTMLElement): void {
  const el = stage.querySelector<HTMLElement>(".verse-text")!;
  const n = el.textContent!.length;
  if (n === 0) return;
  let size = n < 80 ? 9 : n < 160 ? 7.5 : n < 260 ? 6.2 : n < 400 ? 5.2 : 4.4;
  // Several verses may fill more of the screen than one, so they can still be read from the back.
  if (el.querySelector("sup")) size = Math.max(size, 5.2);
  size *= currentScale;
  el.style.fontSize = `${size}cqh`;
  const tooBig = () => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1;
  while (tooBig() && size > 1) {
    size *= 0.92;
    el.style.fontSize = `${size}cqh`;
  }
}

/** Writes the slide's verses and reference onto the stage. */
function writeSlide(stage: HTMLElement, slide: Slide, translation: string): void {
  const text = stage.querySelector<HTMLElement>(".verse-text")!;
  text.replaceChildren();
  slide.verses.forEach((verse, i) => {
    // One verse needs no number. Several flow as one block, each with its small number.
    if (slide.verses.length > 1) {
      if (i > 0) text.append(" ");
      const number = document.createElement("sup");
      number.textContent = String(verse.ref.verse);
      text.append(number);
    }
    text.append(verse.text);
  });

  const parts = [slide.label, translation];
  if (slide.screens > 1) parts.push(`${slide.screen} of ${slide.screens}`);
  stage.querySelector<HTMLElement>(".verse-ref")!.textContent = parts.join(" · ");
  fitText(stage);
}

const FADE_OUT_MS = 350;
/** Set while the old verse is fading out. Each window shows verses on one stage only. */
let fading: number | undefined;
/** Writes the slide that comes in after the fade. A newer slide replaces it, so the last one wins. */
let writeNext: () => void;

export function showSlide(stage: HTMLElement, slide: Slide, translation = "KJV"): void {
  const box = stage.querySelector<HTMLElement>(".verse")!;
  writeNext = () => {
    fading = undefined;
    writeSlide(stage, slide, translation);
    box.classList.add("visible");
  };
  if (box.classList.contains("visible")) {
    // Fade out the old verse, then fade in the new one.
    box.classList.remove("visible");
    fading = setTimeout(() => writeNext(), FADE_OUT_MS);
  } else if (fading === undefined) {
    writeNext();
  }
}

export function clearStage(stage: HTMLElement): void {
  clearTimeout(fading);
  fading = undefined;
  stage.querySelector<HTMLElement>(".verse")!.classList.remove("visible");
}
