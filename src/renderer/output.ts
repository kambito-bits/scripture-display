// The TV window: shows whatever the operator sends.
import { setupStage, applyStyle, showVerse, clearVerse } from "./stage.js";

const stage = document.getElementById("stage")!;
setupStage(stage);

let translation = "KJV";
window.api.translation().then((t) => (translation = t.id));
window.api.getSettings().then((s) => applyStyle(stage, s));
window.api.onStyle((s) => applyStyle(stage, s));
window.api.onShow((verse) => showVerse(stage, verse, translation));
window.api.onClear(() => clearVerse(stage));
