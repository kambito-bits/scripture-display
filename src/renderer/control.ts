// The operator's window on the laptop.
import type { Verse, Settings, DisplayState, SpeechStatus } from "./api";
import { BACKGROUNDS, setupStage, applyStyle, showVerse, clearVerse } from "./stage.js";
import { startMic, stopMic, listMics } from "./mic.js";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const searchForm = $<HTMLFormElement>("search-form");
const searchInput = $<HTMLInputElement>("search");
const results = $("results");
const preview = $("preview");
const liveLabel = $("live-label");
const textScale = $<HTMLInputElement>("text-scale");
const textPosition = $<HTMLSelectElement>("text-position");
const displaySelect = $<HTMLSelectElement>("display");
const displayNote = $("display-note");

let translation = "KJV";
/** Verses currently listed, in order. */
let listed: Verse[] = [];
let selectedIndex = -1;
let live: Verse | null = null;

const sameRef = (a: Verse | null, b: Verse | null) =>
  !!a && !!b && a.ref.book === b.ref.book && a.ref.chapter === b.ref.chapter && a.ref.verse === b.ref.verse;

// ---------- Search and results ----------

async function runSearch() {
  const text = searchInput.value.trim();
  if (!text) return;
  const found = await window.api.search(text);
  results.innerHTML = "";
  listed = [];
  selectedIndex = -1;

  if (found.length === 0) {
    results.innerHTML = `<div class="empty">No Bible reference found in that text. Try a book name and numbers, like "Psalm 23".</div>`;
    return;
  }

  for (const group of found) {
    const heading = document.createElement("h3");
    heading.textContent = group.matched;
    results.appendChild(heading);
    for (const verse of group.verses) {
      const index = listed.length;
      listed.push(verse);
      const row = document.createElement("div");
      row.className = "verse-row";
      row.dataset.index = String(index);
      const label = document.createElement("span");
      label.className = "verse-label";
      label.textContent = verse.label;
      const body = document.createElement("span");
      body.textContent = verse.text;
      row.append(label, body);
      row.addEventListener("click", () => select(index));
      row.addEventListener("dblclick", () => {
        select(index);
        showSelected();
      });
      results.appendChild(row);
    }
  }
  select(0);
  results.focus();
}

function select(index: number) {
  if (index < 0 || index >= listed.length) return;
  selectedIndex = index;
  results.querySelectorAll<HTMLElement>(".verse-row").forEach((row) => {
    row.classList.toggle("selected", Number(row.dataset.index) === index);
  });
  results.querySelector<HTMLElement>(`.verse-row[data-index="${index}"]`)?.scrollIntoView({ block: "nearest" });
}

function markLive() {
  results.querySelectorAll<HTMLElement>(".verse-row").forEach((row) => {
    row.classList.toggle("live", sameRef(listed[Number(row.dataset.index)], live));
  });
}

// ---------- Showing verses ----------

function showSelected() {
  const verse = listed[selectedIndex];
  if (verse) window.api.show(verse);
}

async function step(direction: "next" | "previous") {
  const from = live ?? listed[selectedIndex];
  if (!from) return;
  const verse = await window.api.neighbour(from.ref, direction);
  if (!verse) return;
  const i = listed.findIndex((v) => sameRef(v, verse));
  if (i >= 0) select(i);
  window.api.show(verse);
}

window.api.onShow((verse) => {
  live = verse;
  liveLabel.textContent = verse.label;
  showVerse(preview, verse, translation);
  markLive();
});

window.api.onClear(() => {
  live = null;
  liveLabel.textContent = "Nothing showing";
  clearVerse(preview);
  markLive();
});

// ---------- Background and text settings ----------

function renderSwatches(settings: Settings) {
  const box = $("backgrounds");
  box.innerHTML = "";
  for (const bg of BACKGROUNDS) {
    const button = document.createElement("button");
    button.className = "swatch" + (settings.background === bg.id ? " active" : "");
    button.title = bg.name;
    const mini = document.createElement("div");
    setupStage(mini);
    mini.classList.add(`bg-${bg.id}`);
    const name = document.createElement("span");
    name.textContent = bg.name;
    button.append(mini, name);
    button.addEventListener("click", () => window.api.updateSettings({ background: bg.id }));
    box.appendChild(button);
  }
}

function applySettings(settings: Settings) {
  applyStyle(preview, settings);
  renderSwatches(settings);
  textScale.value = String(settings.textScale);
  textPosition.value = settings.textPosition;
}

window.api.onStyle(applySettings);
textScale.addEventListener("input", () => window.api.updateSettings({ textScale: Number(textScale.value) }));
textPosition.addEventListener("change", () =>
  window.api.updateSettings({ textPosition: textPosition.value as Settings["textPosition"] }),
);
$("import-bg").addEventListener("click", () => window.api.importBackground());

// ---------- TV screen picker ----------

function renderDisplays(state: DisplayState) {
  const previous = displaySelect.value;
  displaySelect.innerHTML = "";
  const externals = state.displays.filter((d) => !d.isPrimary);
  for (const d of externals) {
    const option = document.createElement("option");
    option.value = String(d.id);
    option.textContent = d.label + (d.inUse ? " - showing verses" : "");
    displaySelect.appendChild(option);
  }
  const windowOption = document.createElement("option");
  windowOption.value = "";
  windowOption.textContent = "A normal window on this laptop (for testing)";
  displaySelect.appendChild(windowOption);

  const inUse = externals.find((d) => d.inUse);
  displaySelect.value = inUse ? String(inUse.id) : previous && [...displaySelect.options].some((o) => o.value === previous) ? previous : displaySelect.options[0].value;

  displayNote.textContent = externals.length
    ? state.outputOpen
      ? "The verse screen is open."
      : "The verse screen is closed. Press Open to show it on the TV."
    : "No TV found. Plug one in by HDMI and set Windows to Extend (press Windows key + P). The verse screen will move there by itself.";
}

window.api.onDisplays(renderDisplays);
$("open-output").addEventListener("click", () => {
  const id = displaySelect.value ? Number(displaySelect.value) : null;
  window.api.openOutput(id);
});
$("close-output").addEventListener("click", () => window.api.closeOutput());

// ---------- Microphone ----------

const micToggle = $<HTMLButtonElement>("mic-toggle");
const micSelect = $<HTMLSelectElement>("mic");
const micStatus = $("mic-status");
const heardLine = $("heard");
let listening = false;

async function startListening() {
  showSpeechStatus({ state: "starting" });
  try {
    await startMic(micSelect.value || undefined, async () => {
      await stopListening();
      showSpeechStatus({ state: "error", message: "The microphone was unplugged. Plug it in and press Start listening." });
    });
    if (listening) await window.api.startSpeech();
  } catch (error) {
    if (!listening) return; // Stop was pressed while the microphone was still starting
    await stopListening();
    const blocked = (error as Error).name === "NotAllowedError";
    showSpeechStatus({
      state: "error",
      message: blocked
        ? "Windows is blocking the microphone. Open Settings > Privacy & security > Microphone and turn on access for desktop apps."
        : "No working microphone was found. Check that it is plugged in and that no other app is using it.",
    });
  }
}

async function stopListening() {
  stopMic();
  micToggle.disabled = true;
  await window.api.stopSpeech(); // sends the "off" status
  micToggle.disabled = false;
}

function showSpeechStatus({ state, message }: SpeechStatus) {
  listening = state === "starting" || state === "listening";
  if (!listening) stopMic();
  micToggle.textContent = listening ? "Stop listening" : "Start listening";
  micToggle.classList.toggle("primary", listening);
  micStatus.textContent = { off: "Off", starting: "Starting…", listening: "Listening", error: "Problem" }[state];
  if (state === "error") heardLine.textContent = message ?? "Something went wrong.";
  if (state === "listening") heardLine.textContent = "Heard: …";
}

/** Fills the picker, keeping the saved choice if that microphone is plugged in. */
async function renderMics() {
  const saved = (await window.api.getSettings()).micId;
  const mics = await listMics();
  micSelect.replaceChildren(new Option("Default microphone", ""), ...mics.map((m) => new Option(m.label, m.id)));
  micSelect.value = mics.some((m) => m.id === saved) ? saved! : "";
}

micToggle.addEventListener("click", () => (listening ? stopListening() : startListening()));
micSelect.addEventListener("change", async () => {
  await window.api.updateSettings({ micId: micSelect.value });
  if (listening) startListening(); // switch over straight away
});
navigator.mediaDevices.addEventListener("devicechange", renderMics);
window.api.onSpeechStatus(showSpeechStatus);
window.api.onHeard(({ text }) => (heardLine.textContent = `Heard: ${text}`));

// ---------- Buttons and keyboard ----------

searchForm.addEventListener("submit", (e) => {
  e.preventDefault();
  runSearch();
});
$("show").addEventListener("click", showSelected);
$("clear").addEventListener("click", () => window.api.clear());
$("next").addEventListener("click", () => step("next"));
$("prev").addEventListener("click", () => step("previous"));

document.addEventListener("keydown", (e) => {
  const typing = document.activeElement === searchInput || document.activeElement instanceof HTMLSelectElement;
  if (e.key === "Escape") {
    e.preventDefault();
    window.api.clear();
    return;
  }
  if (typing) return;
  if (e.key === " " || e.key === "Enter") {
    e.preventDefault();
    showSelected();
  } else if (e.key === "ArrowDown") {
    e.preventDefault();
    select(selectedIndex + 1);
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    select(selectedIndex - 1);
  } else if (e.key === "ArrowRight") {
    e.preventDefault();
    step("next");
  } else if (e.key === "ArrowLeft") {
    e.preventDefault();
    step("previous");
  } else if (e.key === "/" || (e.ctrlKey && e.key.toLowerCase() === "f")) {
    e.preventDefault();
    searchInput.focus();
    searchInput.select();
  }
});

// ---------- Start up ----------

setupStage(preview);
window.api.translation().then((t) => {
  translation = t.id;
  $("translation").textContent = t.name;
});
window.api.getSettings().then(applySettings);
window.api.listDisplays().then(renderDisplays);
renderMics();
results.innerHTML = `<div class="empty">Search for a verse to get started.</div>`;
