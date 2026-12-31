import type { Config } from "tailwindcss";

/** Couleurs du logo : bleu nuit et or. */
const NIGHT = "#0B1638";
const BLUE = "#17255C";
const PAPER = "#FFFFFF";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        background: PAPER,
        foreground: NIGHT,
        primary: { DEFAULT: BLUE, foreground: PAPER },
        accent: { DEFAULT: "#FBF1D3", foreground: BLUE },
        muted: { DEFAULT: "#EFF1F8", foreground: "#535D7E" },
        destructive: { DEFAULT: "#B3261E", foreground: PAPER },
        border: "#D3D8E8",
        input: "#8790AE",
        ring: "#4A5FC1",
      },
      // La couleur de « border » tout court.
      borderColor: { DEFAULT: "#D3D8E8" },
    },
  },
} satisfies Config;
