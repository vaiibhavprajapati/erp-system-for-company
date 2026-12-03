/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        earthy: {
          cream: "#e0d9d3",
          stone: "#9f958a",
          taupe: "#918574",
          espresso: "#524639",
          obsidian: "#171614",
        },
        nexora: {
          bg: "#e0d9d3",
          sidebar: "#171614",
          primary: "#524639",
          accent: "#918574",
          text: "#171614",
          secondary: "#9f958a",
          success: "#3F6A4F",
          warning: "#B07A3A",
          danger: "#9E3B33",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
        serif: ["'Cormorant Garamond'", "Georgia", "serif"],
      },
    },
  },
  plugins: [],
};
