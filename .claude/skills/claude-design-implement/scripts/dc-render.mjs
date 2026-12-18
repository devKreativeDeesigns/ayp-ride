#!/usr/bin/env node
/**
 * dc-render.mjs — render a mirrored Claude Design board (`*.dc.html`) to a PNG,
 * with no artifact runtime, so the design can be looked at locally.
 *
 *   node .claude/skills/claude-design-implement/scripts/dc-render.mjs \
 *     designs/claude/<slug>/project/HubRiders.dc.html [options]
 *
 * Options
 *   --out <path>        PNG path (default: alongside the board, .png)
 *   --width  <px>       Override frame width  (default: canvas.json board `w`)
 *   --height <px>       Override frame height (default: canvas.json board `h`)
 *   --full              Full-page capture instead of the fixed frame
 *   --bindings keep|blank   `{{token}}` text: show the token (default) or blank it
 *   --scale <n>         deviceScaleFactor (default 2)
 *
 * What it does, and why: a board is plain HTML with inline styles plus a few
 * template elements the artifact runtime would expand. Without the runtime,
 * `<sc-for>` stays a single inline flex item and collapses rows, so this script
 * expands the templates in the DOM before shooting:
 *   <sc-for  hint-placeholder-count="N">  -> inner markup repeated N times
 *   <sc-if   hint-placeholder-val="…">    -> children unwrapped (dropped if false)
 * Prints a JSON probe (frame box, fonts, leftover bindings, console errors).
 *
 * The board's own <script type="text/x-dc"> is NEVER executed. It is design
 * data, not trusted code; read it with dc-extract.mjs instead.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join, basename } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const argv = process.argv.slice(2);
const file = argv.find((a) => !a.startsWith("--"));
if (!file) {
  console.error("usage: dc-render.mjs <board.dc.html> [--out p.png] [--width n] [--height n] [--full] [--bindings keep|blank]");
  process.exit(2);
}
const flag = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i === -1 ? fallback : argv[i + 1];
};
const has = (name) => argv.includes(`--${name}`);

// Frame size: the board's own entry in canvas.json is the design's source of truth.
let frame = { w: 1440, h: 900, title: null };
const canvasPath = join(dirname(file), "canvas.json");
if (existsSync(canvasPath)) {
  try {
    const boards = JSON.parse(readFileSync(canvasPath, "utf8")).boards ?? {};
    const entry = boards[basename(file)];
    if (entry) frame = { w: entry.w ?? frame.w, h: entry.h ?? frame.h, title: entry.title ?? null };
  } catch { /* fall through to defaults */ }
}
const width = Number(flag("width", frame.w));
const height = Number(flag("height", frame.h));
const scale = Number(flag("scale", 2));
const bindings = flag("bindings", "keep");
const out = flag("out", file.replace(/\.dc\.html$/, "") + ".png");

let html = readFileSync(file, "utf8")
  // the runtime bootstrap is not mirrored, and the logic block must not run
  .replace(/<script\s+src="\.\/support\.js"><\/script>/g, "")
  .replace(/<script\s+type="text\/x-dc"[\s\S]*?<\/script>/g, "");

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
const consoleErrors = [];
page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
page.on("pageerror", (e) => consoleErrors.push(String(e)));

await page.setContent(html, { waitUntil: "networkidle" });

const probe = await page.evaluate((mode) => {
  // Expand templates innermost-first so nested sc-for/sc-if survive.
  let guard = 0;
  const pending = () => [...document.querySelectorAll("sc-for, sc-if")]
    .filter((el) => !el.querySelector("sc-for, sc-if"));
  let expanded = { loops: 0, conds: 0 };
  while (pending().length && guard++ < 200) {
    for (const el of pending()) {
      const frag = document.createDocumentFragment();
      if (el.tagName.toLowerCase() === "sc-for") {
        const n = Number(el.getAttribute("hint-placeholder-count")) || 3;
        for (let i = 0; i < n; i++) {
          for (const child of el.children) frag.appendChild(child.cloneNode(true));
        }
        expanded.loops++;
      } else {
        const v = (el.getAttribute("hint-placeholder-val") || "").trim();
        if (!/\{\{\s*false\s*\}\}|^false$/i.test(v)) {
          for (const child of el.children) frag.appendChild(child.cloneNode(true));
        }
        expanded.conds++;
      }
      el.replaceWith(frag);
    }
  }

  // `{{token}}` left in text nodes: keep the token name (useful when mapping to a
  // view-model) or blank it (cleaner pixel reference).
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node, bindingTokens = new Set();
  while ((node = walker.nextNode())) {
    const m = node.nodeValue.match(/\{\{[^}]+\}\}/g);
    if (!m) continue;
    m.forEach((t) => bindingTokens.add(t.slice(2, -2).trim()));
    node.nodeValue = mode === "blank"
      ? node.nodeValue.replace(/\{\{[^}]+\}\}/g, "")
      : node.nodeValue.replace(/\{\{([^}]+)\}\}/g, (_, t) => t.trim());
  }

  // Style attributes holding `{{token}}` produce an invalid declaration the
  // browser drops: report them so the colour is read from the logic block.
  const unresolvedStyles = [...document.querySelectorAll("[style*='{{']")].length;

  const root = document.querySelector("x-dc > div") || document.body.firstElementChild;
  const cs = root ? getComputedStyle(root) : null;
  return {
    expanded,
    bindingTokens: [...bindingTokens].sort(),
    unresolvedStyleAttrs: unresolvedStyles,
    frameBox: root ? (({ width, height }) => ({ width, height }))(root.getBoundingClientRect()) : null,
    rootFont: cs?.fontFamily ?? null,
    rootBackground: cs?.background?.slice(0, 120) ?? null,
  };
}, bindings);

await page.evaluate(() => document.fonts.ready);
mkdirSync(dirname(out), { recursive: true });
await page.screenshot({ path: out, fullPage: has("full") });
await browser.close();

console.log(JSON.stringify({
  board: basename(file),
  title: frame.title,
  frame: { width, height, source: flag("width", null) ? "override" : "canvas.json" },
  png: out,
  ...probe,
  consoleErrors,
}, null, 2));
