// Theme catalogue (client-safe). The token values live in globals.css as [data-theme="…"] blocks;
// `bg`/`accent` here are only preview swatches and the browser theme-color.
export type ThemeId = "darkroom" | "midnight" | "forest" | "plum" | "graphite" | "paper" | "daylight" | "sage" | "rose" | "sand" | "lime";

export const THEMES: { id: ThemeId; label: string; mode: "dark" | "light"; bg: string; surface: string; accent: string }[] = [
  { id: "darkroom", label: "Darkroom", mode: "dark", bg: "#0f0e0e", surface: "#181615", accent: "#c4372a" },
  { id: "midnight", label: "Midnight", mode: "dark", bg: "#0b1220", surface: "#111a2e", accent: "#2f6fd6" },
  { id: "forest", label: "Forest", mode: "dark", bg: "#0d1511", surface: "#131e18", accent: "#23794c" },
  { id: "plum", label: "Plum", mode: "dark", bg: "#140f1a", surface: "#1c1525", accent: "#7c3fc4" },
  { id: "graphite", label: "Graphite", mode: "dark", bg: "#121212", surface: "#1b1b1b", accent: "#4b5563" },
  { id: "paper", label: "Paper", mode: "light", bg: "#f6f1ea", surface: "#fffdf9", accent: "#b8321f" },
  { id: "daylight", label: "Daylight", mode: "light", bg: "#f3f7fc", surface: "#ffffff", accent: "#1f5fbf" },
  { id: "sage", label: "Sage", mode: "light", bg: "#f1f5ef", surface: "#fbfdf9", accent: "#2a7347" },
  { id: "rose", label: "Rose", mode: "light", bg: "#fbf1f3", surface: "#fffafb", accent: "#b83259" },
  { id: "sand", label: "Sand", mode: "light", bg: "#f7f3e8", surface: "#fffdf6", accent: "#7d5f16" },
  { id: "lime", label: "Lime", mode: "light", bg: "#efeee8", surface: "#ffffff", accent: "#d6f06a" },
];

export const DEFAULT_THEME: ThemeId = "darkroom";
export const THEME_COOKIE = "dl_theme";
export const isTheme = (v: unknown): v is ThemeId => THEMES.some((t) => t.id === v);
