import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        latin: ['Inter', 'system-ui', 'sans-serif'],
        hebrew: ['"Frank Ruhl Libre"', '"Noto Sans Hebrew"', 'serif'],
      },
    },
  },
  plugins: [],
} satisfies Config;
