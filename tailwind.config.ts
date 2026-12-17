import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        obsidian: "#111318",
        paper: "#F6F5F0",
        coral: {
          50: "#FFF1EE",
          100: "#FFE0D9",
          200: "#FFC2B5",
          400: "#FF6B4A",
          500: "#FF4D2D",
          600: "#E63919",
          700: "#C22A0E",
        },
        mint: {
          50: "#ECFDF5",
          100: "#D1FAE5",
          500: "#10B981",
          600: "#059669",
          700: "#047857",
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', '"Inter"', '"Segoe UI"', "system-ui", "-apple-system", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "SFMono-Regular", "Consolas", "monospace"],
      },
      boxShadow: {
        tactile: "0 2px 0 rgba(17, 19, 24, 0.08), 0 12px 30px -12px rgba(17, 19, 24, 0.12)",
        "tactile-lg": "0 4px 0 rgba(17, 19, 24, 0.1), 0 24px 48px -18px rgba(17, 19, 24, 0.2)",
        coral: "0 10px 28px -8px rgba(255, 77, 45, 0.45)",
      },
    },
  },
  plugins: [],
} satisfies Config;
