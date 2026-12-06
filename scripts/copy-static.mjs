// Copies the HTML and CSS files for the windows into dist/renderer,
// next to the JavaScript that TypeScript compiled.
import { cpSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

const from = "src/renderer";
const to = "dist/renderer";
mkdirSync(to, { recursive: true });
for (const name of readdirSync(from)) {
  if (name.endsWith(".html") || name.endsWith(".css")) {
    cpSync(join(from, name), join(to, name));
  }
}
