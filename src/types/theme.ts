export type ThemeId = "nordic-light" | "obsidian-rust" | "alabaster-paper";

export interface AppTheme {
  id: ThemeId;
  label: string;
  isLight: boolean;
  swatch: string;
  canvasBg: string;
  plotBg: string;
  gridLine: string;
  axisLine: string;
  axisText: string;
  curveColor: string;
  peakHighlight: string;
  peakLabel: string;
  cellEdge: string;
  laueRing: string;
  laueBeamFill: string;
  laueBeamStroke: string;
  laueLabel: string;
  laueHoverBg: string;
  laueHoverBorder: string;
  laueHoverText: string;
  stereoBg: string;
  stereoCircle: string;
}

export const THEMES: Record<ThemeId, AppTheme> = {
  "nordic-light": {
    id: "nordic-light",
    label: "Nordic Light",
    isLight: true,
    swatch: "#2563eb",
    canvasBg: "#edf2f7",
    plotBg: "#f8fafc",
    gridLine: "#dbe2ea",
    axisLine: "#64748b",
    axisText: "#475569",
    curveColor: "#2563eb",
    peakHighlight: "#d97706",
    peakLabel: "#1e293b",
    cellEdge: "#475569",
    laueRing: "rgba(100, 116, 139, 0.28)",
    laueBeamFill: "#0f172a",
    laueBeamStroke: "#2563eb",
    laueLabel: "#1e293b",
    laueHoverBg: "rgba(255, 255, 255, 0.96)",
    laueHoverBorder: "#2563eb",
    laueHoverText: "#1d4ed8",
    stereoBg: "#f8fafc",
    stereoCircle: "#2563eb",
  },
  "obsidian-rust": {
    id: "obsidian-rust",
    label: "Obsidian",
    isLight: false,
    swatch: "#f97316",
    canvasBg: "#0d0d10",
    plotBg: "#111114",
    gridLine: "#27272a",
    axisLine: "#52525b",
    axisText: "#a1a1aa",
    curveColor: "#fb923c",
    peakHighlight: "#facc15",
    peakLabel: "#e4e4e7",
    cellEdge: "#71717a",
    laueRing: "rgba(161, 161, 170, 0.22)",
    laueBeamFill: "#f4f4f5",
    laueBeamStroke: "#f97316",
    laueLabel: "#e4e4e7",
    laueHoverBg: "rgba(24, 24, 27, 0.94)",
    laueHoverBorder: "#f97316",
    laueHoverText: "#fdba74",
    stereoBg: "#0f0f12",
    stereoCircle: "#f97316",
  },
  "alabaster-paper": {
    id: "alabaster-paper",
    label: "Alabaster",
    isLight: true,
    swatch: "#0d9488",
    canvasBg: "#ede8de",
    plotBg: "#f9f6f0",
    gridLine: "#ded7c8",
    axisLine: "#78716c",
    axisText: "#57534e",
    curveColor: "#0f766e",
    peakHighlight: "#c2410c",
    peakLabel: "#292524",
    cellEdge: "#57534e",
    laueRing: "rgba(120, 113, 108, 0.28)",
    laueBeamFill: "#1c1917",
    laueBeamStroke: "#0d9488",
    laueLabel: "#292524",
    laueHoverBg: "rgba(252, 251, 247, 0.96)",
    laueHoverBorder: "#0d9488",
    laueHoverText: "#0f766e",
    stereoBg: "#f9f6f0",
    stereoCircle: "#0d9488",
  },
};

export const THEME_LIST: AppTheme[] = [
  THEMES["nordic-light"],
  THEMES["obsidian-rust"],
  THEMES["alabaster-paper"],
];
