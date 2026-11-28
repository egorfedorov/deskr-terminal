import type { Theme } from "./types";

const FONT = 'ui-monospace, SFMono-Regular, "JetBrains Mono", Menlo, Consolas, monospace';
/** Deskr dark: flat, high-contrast, no gradients. */
export const darkTheme: Theme = { bg: "#0b0c0d", grid: "#16181b", line: "#24272b", fg: "#ecedee", mute: "#8e9297", faint: "#565a60", up: "#3ccf91", down: "#f0566a", info: "#6aa8ff", warn: "#e9b44c", violet: "#b48cff", upFill: "rgba(60,207,145,.20)", downFill: "rgba(240,86,106,.20)", font: FONT };
export const lightTheme: Theme = { bg: "#ffffff", grid: "#f0f1f3", line: "#dfe1e5", fg: "#111316", mute: "#5f646b", faint: "#9aa0a7", up: "#0f9d6b", down: "#d6334a", info: "#2f6fe0", warn: "#b7801a", violet: "#7c4ddb", upFill: "rgba(15,157,107,.18)", downFill: "rgba(214,51,74,.18)", font: FONT };
export function resolveTheme(t?: "dark" | "light" | Partial<Theme>): Theme {
  if (t === "light") return lightTheme; if (!t || t === "dark") return darkTheme; return { ...darkTheme, ...t };
}
