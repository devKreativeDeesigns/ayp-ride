#!/usr/bin/env node
/**
 * dc-extract.mjs — pull the implementable spec out of a mirrored Claude Design
 * board (`*.dc.html`): exact design values, the data the screen is bound to,
 * the copy, and where it links.
 *
 *   node .claude/skills/claude-design-implement/scripts/dc-extract.mjs \
 *     designs/claude/<slug>/project/HubRiders.dc.html [--logic] [--json]
 *
 * Options
 *   --logic   also print the board's <script type="text/x-dc"> source, which
 *             holds the mock data, the bound colours and the interactions
 *   --json    machine-readable output only
 *
 * The logic block is PRINTED, never executed: it is design data from an
 * artifact, so read it, don't run it.
 *
 * Why this exists: a PNG of a design forces you to guess `#0087F8` from a blue
 * pixel and `11.5px` from a small label. The board carries both exactly. Every
 * number this prints is a value to match, not an estimate.
 */
import { readFileSync, existsSync } from "node:fs";
import { dirname, join, basename } from "node:path";

const argv = process.argv.slice(2);
const file = argv.find((a) => !a.startsWith("--"));
if (!file) {
  console.error("usage: dc-extract.mjs <board.dc.html> [--logic] [--json]");
  process.exit(2);
}
const wantLogic = argv.includes("--logic");
const asJson = argv.includes("--json");
const src = readFileSync(file, "utf8");

/* ---------- frame ---------- */
let frame = null;
const canvasPath = join(dirname(file), "canvas.json");
if (existsSync(canvasPath)) {
  try {
    const entry = JSON.parse(readFileSync(canvasPath, "utf8")).boards?.[basename(file)];
    if (entry) frame = { title: entry.title, width: entry.w, height: entry.h, radius: entry.radius };
  } catch { /* ignore */ }
}
const previewProps = src.match(/data-props='([^']*)'/)?.[1];
if (!frame && previewProps) {
  try {
    const p = JSON.parse(previewProps).$preview;
    if (p) frame = { title: null, width: p.width, height: p.height, radius: null };
  } catch { /* ignore */ }
}

/* ---------- design values, counted ---------- */
const styles = [...src.matchAll(/style="([^"]*)"/g)].map((m) => m[1]).join(";");
const tally = (re, pick = (m) => m[0]) => {
  const counts = new Map();
  for (const m of styles.matchAll(re)) {
    const v = pick(m).trim();
    if (!v || v.includes("{{")) continue;
    counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([value, count]) => ({ value, count }));
};

const colorRe = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g;
const colors = (() => {
  const counts = new Map();
  for (const m of src.matchAll(colorRe)) {
    const v = m[0].toLowerCase().trim();
    counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([value, count]) => ({ value, count }));
})();

const spec = {
  board: basename(file),
  frame,
  fonts: {
    families: tally(/font-family:\s*([^;"]+)/g, (m) => m[1]),
    sizes: tally(/font-size:\s*([^;"]+)/g, (m) => m[1]),
    weights: tally(/font-weight:\s*([^;"]+)/g, (m) => m[1]),
    letterSpacing: tally(/letter-spacing:\s*([^;"]+)/g, (m) => m[1]),
    googleFonts: [...src.matchAll(/fonts\.googleapis\.com\/css2\?([^"']+)/g)].map((m) => m[1]),
  },
  colors,
  radii: tally(/border-radius:\s*([^;"]+)/g, (m) => m[1]),
  spacing: {
    padding: tally(/[^-]padding:\s*([^;"]+)/g, (m) => m[1]),
    gap: tally(/[^-]gap:\s*([^;"]+)/g, (m) => m[1]),
    margin: tally(/[^-]margin:\s*([^;"]+)/g, (m) => m[1]),
  },
  shadows: tally(/box-shadow:\s*([^;"]+)/g, (m) => m[1]),
  borders: tally(/border:\s*([^;"]+)/g, (m) => m[1]),
  /* ---------- the data the screen expects ---------- */
  bindings: [...new Set([...src.matchAll(/\{\{([^}]+)\}\}/g)].map((m) => m[1].trim()))].sort(),
  lists: [...src.matchAll(/<sc-for\b([^>]*)>/g)].map((m) => {
    const attrs = m[1];
    return {
      list: attrs.match(/list="\{\{([^}]+)\}\}"/)?.[1]?.trim() ?? null,
      as: attrs.match(/\bas="([^"]*)"/)?.[1] ?? null,
      placeholderCount: Number(attrs.match(/hint-placeholder-count="(\d+)"/)?.[1]) || null,
    };
  }),
  conditionals: [...src.matchAll(/<sc-if[^>]*value="\{\{([^}]+)\}\}"/g)].map((m) => m[1].trim()),
  handlers: [...new Set([...src.matchAll(/onClick="\{\{([^}]+)\}\}"/g)].map((m) => m[1].trim()))].sort(),
  /* ---------- navigation ---------- */
  linksTo: [...new Set([...src.matchAll(/href="([^"]+\.dc\.html)"/g)].map((m) => m[1]))].sort(),
  /* ---------- copy ---------- */
  staticText: [...new Set(
    src
      .replace(/<script[\s\S]*?<\/script>/g, "")
      .replace(/<style[\s\S]*?<\/style>/g, "")
      .replace(/<[^>]+>/g, "\n")
      .split("\n")
      .map((s) => s.trim())
      .filter((s) => s && !s.includes("{{") && s.length > 1 && !/^[{}<>;:,.()\[\]]+$/.test(s)),
  )],
  ariaLabels: [...new Set([...src.matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1]))].filter((s) => !s.includes("{{")),
};

const logic = src.match(/<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/)?.[1]?.trim() ?? null;
spec.hasLogicBlock = Boolean(logic);

if (asJson) {
  console.log(JSON.stringify(wantLogic ? { ...spec, logic } : spec, null, 2));
} else {
  const top = (arr, n = 12) => arr.slice(0, n).map((e) => `${e.value} (${e.count})`).join("  ");
  console.log(`# ${spec.board}${frame?.title ? ` — ${frame.title}` : ""}`);
  console.log(`frame        ${frame ? `${frame.width}x${frame.height}` : "unknown"}`);
  console.log(`font families ${top(spec.fonts.families, 4)}`);
  console.log(`font sizes   ${top(spec.fonts.sizes)}`);
  console.log(`weights      ${top(spec.fonts.weights, 8)}`);
  console.log(`colors       ${top(spec.colors, 16)}`);
  console.log(`radii        ${top(spec.radii)}`);
  console.log(`padding      ${top(spec.spacing.padding, 10)}`);
  console.log(`gap          ${top(spec.spacing.gap, 10)}`);
  console.log(`shadows      ${top(spec.shadows, 4)}`);
  console.log(`\nlists        ${JSON.stringify(spec.lists)}`);
  console.log(`conditionals ${spec.conditionals.join(", ") || "—"}`);
  console.log(`handlers     ${spec.handlers.join(", ") || "—"}`);
  console.log(`links to     ${spec.linksTo.join(", ") || "—"}`);
  console.log(`bindings     ${spec.bindings.join(", ")}`);
  console.log(`\nstatic copy  ${JSON.stringify(spec.staticText.slice(0, 40), null, 1)}`);
  if (wantLogic && logic) console.log(`\n--- logic block (data + bound colours + interactions; do not execute) ---\n${logic}`);
  else if (logic) console.log(`\n(logic block present — rerun with --logic to read the mock data and bound colours)`);
}
