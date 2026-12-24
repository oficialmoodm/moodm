export interface Theme {
  id: string;
  name: string;
  subtitle: string;
  accentName: string;
  background: string;
  surface: string;
  surfaceElevated: string;
  card: string;
  border: string;
  text: string;
  textSecondary: string;
  muted: string;
  accent: string;
  accentGlow: string;
  accentMuted: string;
  tabBarBg: string;
  tabBarBorder: string;
  gradientHeader: [string, string];
  gradientCard: [string, string];
  gradientPlayer: [string, string, string];
  vinylLabel: string;
}

export const THEMES: Record<string, Theme> = {
  noches: {
    id: "noches",
    name: "Noches de Estudio",
    subtitle: "Pizarra profunda y acento cian nórdico",
    accentName: "Cian Ártico",
    background: "#070b0d",
    surface: "#0e1417",
    surfaceElevated: "#151e22",
    card: "#121a1e",
    border: "#202c33",
    text: "#f2f5f7",
    textSecondary: "#c2cbd0",
    muted: "#7c8d96",
    accent: "#64b5d6",
    accentGlow: "rgba(100, 181, 214, 0.25)",
    accentMuted: "#2d4b57",
    tabBarBg: "rgba(14, 20, 23, 0.94)",
    tabBarBorder: "#1e2930",
    gradientHeader: ["#142026", "#070b0d"],
    gradientCard: ["#151f24", "#0e1518"],
    gradientPlayer: ["#162329", "#0e1518", "#070b0d"],
    vinylLabel: "#64b5d6",
  },
  rubia: {
    id: "rubia",
    name: "Rubia Dorada",
    subtitle: "Ámbar acústico, calor analógico de vinilo",
    accentName: "Oro Champagne",
    background: "#0c0a07",
    surface: "#18140e",
    surfaceElevated: "#241e15",
    card: "#1c1710",
    border: "#362c1d",
    text: "#fdf8ef",
    textSecondary: "#d6c9b4",
    muted: "#9e917d",
    accent: "#e5b158",
    accentGlow: "rgba(229, 177, 88, 0.28)",
    accentMuted: "#4f3c1b",
    tabBarBg: "rgba(24, 20, 14, 0.94)",
    tabBarBorder: "#332818",
    gradientHeader: ["#261f14", "#0c0a07"],
    gradientCard: ["#231d14", "#15110a"],
    gradientPlayer: ["#282014", "#18130c", "#0c0a07"],
    vinylLabel: "#e5b158",
  },
  esmeralda: {
    id: "esmeralda",
    name: "Bóveda Esmeralda",
    subtitle: "Verde criptográfico y seguridad militar",
    accentName: "Menta Neón",
    background: "#060d09",
    surface: "#0c1711",
    surfaceElevated: "#13231a",
    card: "#0f1c15",
    border: "#1d3829",
    text: "#f0faf4",
    textSecondary: "#c1dcce",
    muted: "#789c89",
    accent: "#4ade80",
    accentGlow: "rgba(74, 222, 128, 0.25)",
    accentMuted: "#1b442a",
    tabBarBg: "rgba(12, 23, 17, 0.94)",
    tabBarBorder: "#1b3325",
    gradientHeader: ["#14281c", "#060d09"],
    gradientCard: ["#13241b", "#0a150e"],
    gradientPlayer: ["#162a1f", "#0e1b13", "#060d09"],
    vinylLabel: "#4ade80",
  },
  medianoche: {
    id: "medianoche",
    name: "Medianoche OLED",
    subtitle: "Negro puro profundo con violeta eléctrico",
    accentName: "Violeta Eléctrico",
    background: "#000000",
    surface: "#0a0a0e",
    surfaceElevated: "#14141d",
    card: "#0e0e14",
    border: "#232332",
    text: "#ffffff",
    textSecondary: "#d0d0e2",
    muted: "#7e7e9a",
    accent: "#a78bfa",
    accentGlow: "rgba(167, 139, 250, 0.3)",
    accentMuted: "#3c3162",
    tabBarBg: "rgba(10, 10, 14, 0.96)",
    tabBarBorder: "#20202e",
    gradientHeader: ["#18152c", "#000000"],
    gradientCard: ["#151423", "#08080d"],
    gradientPlayer: ["#1d1933", "#0f0e1a", "#000000"],
    vinylLabel: "#a78bfa",
  },
  oceano: {
    id: "oceano",
    name: "Océano Profundo",
    subtitle: "Azul medianoche y turquesa bioluminiscente",
    accentName: "Turquesa Glaciar",
    background: "#050a12",
    surface: "#0a1322",
    surfaceElevated: "#101d33",
    card: "#0d182b",
    border: "#182b4a",
    text: "#f0f6ff",
    textSecondary: "#c4d6ee",
    muted: "#748ca8",
    accent: "#38bdf8",
    accentGlow: "rgba(56, 189, 248, 0.28)",
    accentMuted: "#194263",
    tabBarBg: "rgba(10, 19, 34, 0.94)",
    tabBarBorder: "#192942",
    gradientHeader: ["#10223d", "#050a12"],
    gradientCard: ["#112038", "#08111d"],
    gradientPlayer: ["#132745", "#0c1729", "#050a12"],
    vinylLabel: "#38bdf8",
  },
};

export const DEFAULT_THEME_ID = "noches";
