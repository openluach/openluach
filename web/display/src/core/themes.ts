import jerusalem from "@/assets/backgrounds/jerusalem.jpg";
import marble from "@/assets/backgrounds/marble.jpg";
import stars from "@/assets/backgrounds/stars.jpg";

/**
 * Thèmes visuels du tableau. Chaque thème n'est qu'un jeu de variables CSS : le contenu
 * et la disposition ne changent pas, seule l'apparence change. Choisi dans l'administration.
 */
export interface Theme {
  id: string;
  label: string;
  vars: Record<string, string>;
}

// Suez One n'est chargée que pour l'hébreu : le latin et les chiffres passent à Rubik.
const WARM = { "--font-display": "'Suez One', 'Rubik', sans-serif", "--display-weight": "400" };
const CLEAN = { "--font-display": "'Rubik', sans-serif", "--display-weight": "800" };

export const THEMES: Record<string, Theme> = {
  // Fond sombre, une couleur d'accent discrète. Repose l'œil, très lisible de loin.
  modern_dark: {
    id: "modern_dark",
    label: "Sobre et moderne",
    vars: {
      "--bg": "#0b1220",
      "--bg-image": "radial-gradient(1200px 800px at 70% -10%, rgba(108,182,255,0.08), transparent)",
      "--fg": "#eef2f8",
      "--muted": "#9fb0c8",
      "--border": "rgba(255,255,255,0.10)",
      "--accent": "#6cb6ff",
      "--panel": "rgba(255,255,255,0.045)",
      "--panel-solid": "#111b2e",
      "--title-bg": "rgba(108,182,255,0.16)",
      "--title-ink": "#0c1a2e",
      "--title-fg": "#cfe6ff",
      "--plaque": "rgba(255,255,255,0.07)",
      "--clock": "#ffffff",
      ...CLEAN,
    },
  },
  // Crème/parchemin, or et bordeaux : esprit beit knesset traditionnel.
  warm_classic: {
    id: "warm_classic",
    label: "Classique chaleureux",
    vars: {
      "--bg": "#f4e8cd",
      "--bg-image": "linear-gradient(180deg, #f7eed8 0%, #efe1be 100%)",
      "--fg": "#2c1d0e",
      "--muted": "#7a5c34",
      "--border": "#c9a45c",
      "--accent": "#9a1c2b",
      "--panel": "rgba(255,251,238,0.7)",
      "--panel-solid": "#fdf6e3",
      "--title-bg": "#7d1a28",
      "--title-ink": "#7d1a28",
      "--title-fg": "#fdf1d3",
      "--plaque": "linear-gradient(180deg, #fff4d2, #f3d998)",
      "--clock": "#7d1a28",
      ...WARM,
    },
  },
  // Fond clair à fort contraste, pour une télé en pleine lumière.
  daylight: {
    id: "daylight",
    label: "Clair / plein jour",
    vars: {
      "--bg": "#f6f8fb",
      "--bg-image": "none",
      "--fg": "#0c1118",
      "--muted": "#44566c",
      "--border": "rgba(12,24,48,0.14)",
      "--accent": "#1668d6",
      "--panel": "#ffffff",
      "--panel-solid": "#ffffff",
      "--title-bg": "#1668d6",
      "--title-ink": "#1668d6",
      "--title-fg": "#ffffff",
      "--plaque": "#eef3fa",
      "--clock": "#0f4ea8",
      ...CLEAN,
    },
  },
  // Toits de Jérusalem au crépuscule, trois étoiles dans l'en-tête.
  starry_night: {
    id: "starry_night",
    label: "Nuit étoilée",
    vars: {
      "--bg": "#0a1a3f",
      "--bg-image": `url("${stars}")`,
      "--fg": "#ffffff",
      "--muted": "#c9d6ef",
      "--border": "rgba(227,198,107,0.30)",
      "--accent": "#e3c66b",
      "--panel": "rgba(8,20,58,0.62)",
      "--panel-solid": "#0a1a48",
      "--title-bg": "rgba(227,198,107,0.18)",
      "--title-ink": "#0a1640",
      "--title-fg": "#f3dc93",
      "--plaque": "rgba(255,255,255,0.09)",
      "--clock": "#ffffff",
      ...CLEAN,
    },
  },
  // Marbre et colonnes, cadres dorés et texte bleu marine : les couleurs de l'ancien tableau.
  legacy: {
    id: "legacy",
    label: "Comme l'ancien tableau",
    vars: {
      "--bg": "#f1eae0",
      "--bg-image": `url("${marble}")`,
      "--fg": "#0f1f5c",
      "--muted": "#33406f",
      "--border": "#b8975a",
      "--accent": "#2b3ba8",
      "--panel": "rgba(255,251,238,0.78)",
      "--panel-solid": "#fdf6e4",
      "--title-bg": "#16265f",
      "--title-ink": "#16265f",
      "--title-fg": "#fbeec6",
      "--plaque": "linear-gradient(180deg, #fff3cd, #f4d898)",
      "--clock": "#22339c",
      ...WARM,
    },
  },
  // Aquarelle du Kotel et des collines.
  jerusalem: {
    id: "jerusalem",
    label: "Jérusalem",
    vars: {
      "--bg": "#fbf5ea",
      "--bg-image": `url("${jerusalem}")`,
      "--fg": "#2b2116",
      "--muted": "#6d5a41",
      "--border": "#c8a873",
      "--accent": "#8a4b12",
      "--panel": "rgba(255,253,247,0.74)",
      "--panel-solid": "#fffaf0",
      "--title-bg": "#7a5426",
      "--title-ink": "#7a5426",
      "--title-fg": "#fff6e0",
      "--plaque": "linear-gradient(180deg, #fff6de, #f1dcb0)",
      "--clock": "#6a3f12",
      ...WARM,
    },
  },
};

export const DEFAULT_THEME = "modern_dark";

/** Applique un thème nommé (variables CSS sur la racine). Thème inconnu → thème par défaut. */
export function applyNamedTheme(id: string | undefined): void {
  const theme = THEMES[id ?? DEFAULT_THEME] ?? THEMES[DEFAULT_THEME];
  const root = document.documentElement;
  for (const [k, v] of Object.entries(theme.vars)) root.style.setProperty(k, v);
  root.setAttribute("data-theme", theme.id);
}
