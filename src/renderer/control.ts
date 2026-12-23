// The operator's window on the laptop.
import type { Verse, Slide, Settings, DisplayState, SpeechStatus, TranslationInfo } from "./api";
import { BACKGROUNDS, setupStage, applyStyle, showSlide, clearStage } from "./stage.js";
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
const translationSelect = $<HTMLSelectElement>("translation");
const notice = $("notice");

/** The chosen Bible's id. */
let translation = "KJV";
/** The text last searched for, so it can be looked up again in another Bible. */
let lastSearch = "";
/** Verses currently listed, in order. */
let listed: Verse[] = [];
let selectedIndex = -1;
/** The other end of the selection. The same as selectedIndex when one verse is selected. */
let selectionStart = -1;
let live: Slide | null = null;

const sameRef = (a: Verse, b: Verse) =>
  a.ref.book === b.ref.book && a.ref.chapter === b.ref.chapter && a.ref.verse === b.ref.verse;

// ---------- Search and results ----------

async function runSearch() {
  const text = searchInput.value.trim();
  if (!text || (await runCommand(text))) return;
  lastSearch = text;
  setNotice("");
  await listResults(text);
  results.focus();
}

/** Does what "next four verses" or "go back" asks. Returns false when the text is not a command. */
async function runCommand(text: string): Promise<boolean> {
  const command = await window.api.command(text);
  if (command) move(command.direction, command.count);
  return command !== null;
}

/**
 * Called for each phrase from the microphone. Commands change the TV at once. References are
 * listed, ready for the operator to show, and anything else is ignored.
 */
async function runHeard(text: string) {
  if (await runCommand(text)) return;
  const [found] = await window.api.search(text);
  if (!found) return;
  lastSearch = text;
  setNotice("");
  await listResults(text);
  if (autoShow.checked) window.api.show(found.verses);
}

/** Looks `text` up in the chosen Bible and lists the verses. Selects `keep` if it is among them. */
async function listResults(text: string, keep: Verse | null = null) {
  const [found, missing] = await Promise.all([window.api.search(text), window.api.missing(text)]);
  results.innerHTML = "";
  listed = [];
  selectedIndex = selectionStart = -1;

  for (const message of missing) {
    const row = document.createElement("div");
    row.className = "empty";
    row.textContent = `${message}.`;
    results.appendChild(row);
  }
  if (found.length === 0) {
    if (missing.length) return;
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
      row.addEventListener("click", (e) => select(index, e.shiftKey));
      row.addEventListener("dblclick", () => {
        select(index);
        showSelected();
      });
      results.appendChild(row);
    }
  }
  select(Math.max(0, listed.findIndex((v) => keep && sameRef(v, keep))));
  markLive();
}

/** Selects one verse. With `extend`, selects every verse from the first one chosen to this one. */
function select(index: number, extend = false) {
  if (index < 0 || index >= listed.length) return;
  selectedIndex = index;
  if (!extend) selectionStart = index;
  const chosen = selectedVerses();
  results.querySelectorAll<HTMLElement>(".verse-row").forEach((row) => {
    row.classList.toggle("selected", chosen.includes(listed[Number(row.dataset.index)]));
  });
  results.querySelector<HTMLElement>(`.verse-row[data-index="${index}"]`)?.scrollIntoView({ block: "nearest" });
}

/** The selected verses, in the order they are listed. */
function selectedVerses(): Verse[] {
  if (selectedIndex < 0) return [];
  return listed.slice(Math.min(selectionStart, selectedIndex), Math.max(selectionStart, selectedIndex) + 1);
}

function markLive() {
  results.querySelectorAll<HTMLElement>(".verse-row").forEach((row) => {
    const verse = listed[Number(row.dataset.index)];
    row.classList.toggle(
      "live",
      !!live && live.verses.some((v) => sameRef(v, verse) && v.translation === verse.translation),
    );
  });
}

// ---------- Showing verses ----------

function showSelected() {
  const verses = selectedVerses();
  if (!verses.length) return;
  setNotice("");
  window.api.show(verses);
}

function move(direction: "next" | "previous", count: number) {
  const hasScreen = live && (direction === "next" ? live.screen < live.screens : live.screen > 1);
  if (live && live.verses[0].translation !== translation && !(count === 1 && hasScreen)) {
    // The TV kept its verse when the Bible was switched, so "next" could jump somewhere else.
    setNotice(`The TV still shows ${live.label} (${live.verses[0].translation}). Show a verse from the list first.`);
    return;
  }
  // With nothing on the TV, count from the selection: on from its end, or back from its start.
  const chosen = selectedVerses();
  const from = direction === "next" ? chosen.at(-1) : chosen[0];
  window.api.move(direction, count, from?.ref);
}

/** Selects the first verse on the TV that is in the list. */
function selectLive(slide: Slide) {
  for (const verse of slide.verses) {
    // A verse can be listed twice. If the operator is on one of them already, stay there.
    const current = selectedVerses()[0];
    const i = current && sameRef(current, verse) ? listed.indexOf(current) : listed.findIndex((v) => sameRef(v, verse));
    if (i >= 0) return select(i);
  }
}

window.api.onShow((slide) => {
  live = slide;
  liveLabel.textContent = slide.label + (slide.screens > 1 ? ` · screen ${slide.screen} of ${slide.screens}` : "");
  showSlide(preview, slide);
  markLive();
  selectLive(slide);
});

window.api.onClear(() => {
  live = null;
  liveLabel.textContent = "Nothing showing";
  setNotice("");
  clearStage(preview);
  markLive();
});

// ---------- Choosing a Bible ----------

const SCOPES = { full: "", nt: "New Testament only", ot: "Old Testament only", partial: "Some books only" };

function setNotice(text: string) {
  notice.textContent = text;
  notice.hidden = !text;
}

function renderTranslations(all: TranslationInfo[]) {
  translationSelect.innerHTML = "";
  for (const [group, title] of [["modern", "Modern"], ["classic", "Classic"]]) {
    const box = document.createElement("optgroup");
    box.label = title;
    for (const t of all.filter((one) => one.group === group)) {
      const option = document.createElement("option");
      option.value = t.id;
      option.textContent = [t.name, SCOPES[t.scope]].filter(Boolean).join(" - ");
      box.appendChild(option);
    }
    if (box.children.length) translationSelect.appendChild(box);
  }
}

function applyTranslation(t: TranslationInfo) {
  translation = t.id;
  translationSelect.value = t.id;
  $("bible-note").textContent = [t.note, t.credit].filter(Boolean).join(" ");
}

translationSelect.addEventListener("change", () => {
  // Give the keyboard back to the verse list, so the arrow keys don't change Bible again.
  results.focus();
  window.api.setTranslation(translationSelect.value);
});

window.api.onTranslation(async (change) => {
  applyTranslation(change.translation);
  setNotice(change.notice);
  if (lastSearch) await listResults(lastSearch, listed[selectedIndex] ?? null);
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
  autoShow.checked = settings.autoShow;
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
const autoShow = $<HTMLInputElement>("auto-show");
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
autoShow.addEventListener("change", () => window.api.updateSettings({ autoShow: autoShow.checked }));
navigator.mediaDevices.addEventListener("devicechange", renderMics);
window.api.onSpeechStatus(showSpeechStatus);
window.api.onHeard(({ text, isFinal }) => {
  heardLine.textContent = `Heard: ${text}`;
  if (isFinal) runHeard(text);
});

// ---------- Buttons and keyboard ----------

searchForm.addEventListener("submit", (e) => {
  e.preventDefault();
  runSearch();
});
$("show").addEventListener("click", showSelected);
$("clear").addEventListener("click", () => window.api.clear());
$("next").addEventListener("click", () => move("next", 1));
$("prev").addEventListener("click", () => move("previous", 1));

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
    if (!e.repeat) showSelected();
  } else if (e.key === "ArrowDown") {
    e.preventDefault();
    select(selectedIndex + 1, e.shiftKey);
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    select(selectedIndex - 1, e.shiftKey);
  } else if (e.key === "ArrowRight") {
    e.preventDefault();
    move("next", 1);
  } else if (e.key === "ArrowLeft") {
    e.preventDefault();
    move("previous", 1);
  } else if (e.key === "/" || (e.ctrlKey && e.key.toLowerCase() === "f")) {
    e.preventDefault();
    searchInput.focus();
    searchInput.select();
  }
});

// ---------- Start up ----------

setupStage(preview);
window.api.translations().then((all) => {
  renderTranslations(all);
  return window.api.translation().then(applyTranslation);
});
window.api.getSettings().then(applySettings);
window.api.listDisplays().then(renderDisplays);
renderMics();
results.innerHTML = `<div class="empty">Search for a verse to get started.</div>`;
