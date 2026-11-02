// Theme tokens. Every component reads these CSS variables, so switching a theme
// or applying a client's brand never touches component code. Colors are OKLCH:
// [lightness 0-1, chroma, hue].

export type Oklch = readonly [number, number, number];

export const THEMES = [
  { id: "blue", label: "Blue", mode: "light", hue: 255, chroma: 0.17 },
  { id: "mint_green", label: "Mint green", mode: "light", hue: 165, chroma: 0.11 },
  { id: "light_purple", label: "Light purple", mode: "light", hue: 295, chroma: 0.15 },
  { id: "brown", label: "Brown", mode: "light", hue: 55, chroma: 0.08 },
  { id: "red", label: "Red", mode: "light", hue: 27, chroma: 0.19 },
  { id: "gunmetal_gray", label: "Gunmetal gray", mode: "dark", hue: 240, chroma: 0.015 },
  { id: "dark", label: "Dark", mode: "dark", hue: 260, chroma: 0.006 },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];
export const DEFAULT_THEME: ThemeId = "blue";
export const isThemeId = (v: unknown): v is ThemeId => THEMES.some((t) => t.id === v);
export const themeMode = (id: ThemeId) => THEMES.find((t) => t.id === id)!.mode;

type Tokens = Record<string, Oklch>;

function lightTokens(h: number, c: number): Tokens {
  const ink: Oklch = [0.22, 0.02, h];
  return {
    background: [0.975, 0.006, h],
    foreground: ink,
    card: [1, 0, 0],
    "card-foreground": ink,
    popover: [1, 0, 0],
    "popover-foreground": ink,
    primary: [0.5, c, h],
    "primary-foreground": [0.99, 0, 0],
    secondary: [0.95, c * 0.18, h],
    "secondary-foreground": [0.3, c * 0.6, h],
    muted: [0.96, 0.006, h],
    "muted-foreground": [0.48, 0.02, h],
    accent: [0.94, c * 0.25, h],
    "accent-foreground": [0.32, c * 0.7, h],
    destructive: [0.55, 0.21, 27],
    // Strong enough to see in daylight: cards and dividers, then form fields.
    border: [0.84, 0.014, h],
    input: [0.7, 0.02, h],
    ring: [0.6, c * 0.8, h],
    sidebar: [0.975, 0.012, h],
    "sidebar-foreground": ink,
    "sidebar-primary": [0.5, c, h],
    "sidebar-primary-foreground": [0.99, 0, 0],
    "sidebar-accent": [0.93, c * 0.25, h],
    "sidebar-accent-foreground": [0.3, c * 0.7, h],
    "sidebar-border": [0.9, 0.012, h],
    "sidebar-ring": [0.6, c * 0.8, h],
    "chart-1": [0.55, c, h],
    "chart-2": [0.65, 0.13, (h + 120) % 360],
    "chart-3": [0.6, 0.14, (h + 200) % 360],
    "chart-4": [0.72, 0.13, (h + 60) % 360],
    "chart-5": [0.5, 0.1, (h + 280) % 360],
  };
}

function darkTokens(h: number, c: number, id: ThemeId): Tokens {
  // Gunmetal sits on lighter, blue-gray steel; dark goes near-black.
  const base = id === "gunmetal_gray" ? 0.27 : 0.17;
  const paper: Oklch = [0.96, 0.004, h];
  const accentHue = id === "gunmetal_gray" ? 225 : 255;
  return {
    background: [base, c, h],
    foreground: paper,
    card: [base + 0.04, c, h],
    "card-foreground": paper,
    popover: [base + 0.05, c, h],
    "popover-foreground": paper,
    primary: [0.78, 0.11, accentHue],
    "primary-foreground": [0.2, 0.03, accentHue],
    secondary: [base + 0.08, c, h],
    "secondary-foreground": paper,
    muted: [base + 0.07, c, h],
    "muted-foreground": [0.76, 0.012, h],
    accent: [base + 0.09, c * 1.5, h],
    "accent-foreground": paper,
    destructive: [0.7, 0.18, 25],
    border: [base + 0.17, c, h],
    input: [base + 0.3, c, h],
    ring: [0.7, 0.1, accentHue],
    sidebar: [base - 0.03, c, h],
    "sidebar-foreground": paper,
    "sidebar-primary": [0.78, 0.11, accentHue],
    "sidebar-primary-foreground": [0.2, 0.03, accentHue],
    "sidebar-accent": [base + 0.08, c * 1.5, h],
    "sidebar-accent-foreground": paper,
    "sidebar-border": [base + 0.1, c, h],
    "sidebar-ring": [0.7, 0.1, accentHue],
    "chart-1": [0.75, 0.12, accentHue],
    "chart-2": [0.75, 0.13, 160],
    "chart-3": [0.78, 0.13, 80],
    "chart-4": [0.7, 0.15, 25],
    "chart-5": [0.72, 0.13, 300],
  };
}

export function themeTokens(id: ThemeId): Tokens {
  const t = THEMES.find((x) => x.id === id)!;
  return t.mode === "light" ? lightTokens(t.hue, t.chroma) : darkTokens(t.hue, t.chroma, t.id);
}

const fmt = ([l, c, h]: Oklch) => `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${h.toFixed(1)})`;

export function themeCss(): string {
  return THEMES.map((t) => {
    const vars = Object.entries(themeTokens(t.id))
      .map(([k, v]) => `--${k}:${fmt(v)};`)
      .join("");
    return `[data-theme="${t.id}"]{${vars}color-scheme:${t.mode};}`;
  }).join("\n");
}

// ---- Contrast (WCAG 2.x), used by tests and by the brand color check ----

function oklchToLinearRgb([l, c, h]: Oklch): [number, number, number] {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clamp = (x: number) => Math.min(1, Math.max(0, x));
  return [
    clamp(4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_),
    clamp(-1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_),
    clamp(-0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_),
  ];
}

const luminanceOfLinear = ([r, g, b]: [number, number, number]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

export function hexLuminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return luminanceOfLinear([lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255)]);
}

export const contrastFromLuminance = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

export const contrast = (fg: Oklch, bg: Oklch) =>
  contrastFromLuminance(luminanceOfLinear(oklchToLinearRgb(fg)), luminanceOfLinear(oklchToLinearRgb(bg)));

// The token pairs that carry readable text, and the minimum ratio each needs.
export const TEXT_PAIRS: [string, string, number][] = [
  ["foreground", "background", 7],
  ["card-foreground", "card", 7],
  ["popover-foreground", "popover", 7],
  ["primary-foreground", "primary", 4.5],
  ["secondary-foreground", "secondary", 4.5],
  ["muted-foreground", "background", 4.5],
  ["muted-foreground", "muted", 4.5],
  ["accent-foreground", "accent", 4.5],
  ["sidebar-foreground", "sidebar", 7],
  ["sidebar-primary-foreground", "sidebar-primary", 4.5],
  ["sidebar-accent-foreground", "sidebar-accent", 4.5],
];

// For a client's brand color: the text color that reads on it, or null if
// neither black nor white reaches AA.
export function readableOn(hex: string): "#ffffff" | "#111111" | null {
  const lum = hexLuminance(hex);
  const white = contrastFromLuminance(lum, 1);
  const black = contrastFromLuminance(lum, hexLuminance("#111111"));
  const best = white >= black ? "#ffffff" : "#111111";
  return Math.max(white, black) >= 4.5 ? best : null;
}
