// Shared code that draws a verse onto a "stage" element.
// Used by the TV window and by the preview in the control window.

export interface StageVerse {
  label: string;
  text: string;
  translation: string; // e.g. "KJV"
}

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
  const text = stage.querySelector<HTMLElement>(".verse-text")!;
  if (text.textContent) fitText(stage, text.textContent);
}

/** Picks a font size from the verse length, then shrinks until it fits. */
function fitText(stage: HTMLElement, value: string): void {
  const el = stage.querySelector<HTMLElement>(".verse-text")!;
  const n = value.length;
  let size = n < 80 ? 9 : n < 160 ? 7.5 : n < 260 ? 6.2 : n < 400 ? 5.2 : 4.4;
  size *= currentScale;
  el.style.fontSize = `${size}cqh`;
  for (let i = 0; i < 20 && el.scrollHeight > el.clientHeight + 1 && size > 2.5; i++) {
    size *= 0.92;
    el.style.fontSize = `${size}cqh`;
  }
}

export function showVerse(stage: HTMLElement, verse: StageVerse): void {
  const box = stage.querySelector<HTMLElement>(".verse")!;
  const write = () => {
    stage.querySelector<HTMLElement>(".verse-text")!.textContent = verse.text;
    stage.querySelector<HTMLElement>(".verse-ref")!.textContent = `${verse.label} · ${verse.translation}`;
    fitText(stage, verse.text);
    box.classList.add("visible");
  };
  if (box.classList.contains("visible")) {
    // Fade out the old verse, then fade in the new one.
    box.classList.remove("visible");
    setTimeout(write, 350);
  } else {
    write();
  }
}

export function clearVerse(stage: HTMLElement): void {
  stage.querySelector<HTMLElement>(".verse")!.classList.remove("visible");
}
