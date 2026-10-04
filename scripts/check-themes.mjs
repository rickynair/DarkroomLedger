// Contrast check for every theme in globals.css. Run: node scripts/check-themes.mjs
import { readFileSync } from "node:fs";
const css = readFileSync("src/app/globals.css", "utf8");
const blocks = [...css.matchAll(/(\[data-theme="(\w+)"\]|:root, \[data-theme="darkroom"\]) \{(\s*color-scheme[^}]*)\}/g)];
const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
let bad = 0;
for (const m of blocks) {
  const name = m[2] ?? "darkroom";
  const t = Object.fromEntries([...m[3].matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/gi)].map((x) => [x[1], x[2]]));
  const checks = [
    ["fg/bg", t.fg, t.bg, 7], ["fg/surface", t.fg, t.surface, 7], ["muted/bg", t.muted, t.bg, 4.5], ["muted/surface", t.muted, t.surface, 4.5], ["muted/surface-2", t.muted, t["surface-2"], 4.5],
    ["on-accent/accent-solid", t["on-accent"], t["accent-solid"], 4.5], ["on-accent/accent-hover", t["on-accent"], t["accent-hover"], 4.5],
    ["accent/bg", t.accent, t.bg, 3], ["accent/surface", t.accent, t.surface, 3],
    ["amber/surface", t.amber, t.surface, 4.5], ["amber/surface-2", t.amber, t["surface-2"], 4.5], ["ok/surface", t.ok, t.surface, 4.5], ["bad/surface", t.bad, t.surface, 4.5], ["bad-text/surface", t["bad-text"], t.surface, 4.5],
    ["partial/surface", t.partial, t.surface, 4.5], ["draft/surface", t.draft, t.surface, 4.5], ["placeholder/surface-2", t.placeholder, t["surface-2"], 4.5],
    ["border/bg", t.border, t.bg, 1.15], ["chart-a/surface", t["chart-a"], t.surface, 3], ["chart-b/surface", t["chart-b"], t.surface, 3],
  ];
  const fails = checks.filter(([, a, b, min]) => cr(a, b) < min);
  console.log(`${name.padEnd(9)} ${fails.length ? "FAIL" : "ok  "} ` + fails.map(([n, a, b, min]) => `${n} ${cr(a, b).toFixed(2)}<${min}`).join("; "));
  bad += fails.length;
}
process.exit(bad ? 1 : 0);
