/**
 * What: konfigurasi palet warna datar tanpa gradasi dan font untuk Tailwind CSS
 * Why: mewarisi identitas visual bersih pas-crm (aksen primer biru + tiga warna status)
 * @type {import('tailwindcss').Config}
 */
module.exports = {
  content: ["./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      fontFamily: {
        body: ["var(--font-inter)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      colors: {
        ink: { DEFAULT: "#0F172A", soft: "#334155" },
        kertas: "#F5F7FA",
        garis: "#E2E8F0",
        primer: { DEFAULT: "#1D4ED8", gelap: "#1E40AF", muda: "#E8EEFD" },
        sukses: { DEFAULT: "#15803D", muda: "#E6F4EA" },
        waspada: { DEFAULT: "#B45309", muda: "#FDF1DC" },
        bahaya: { DEFAULT: "#B91C1C", muda: "#FBE9E9" },
      },
    },
  },
  plugins: [],
};
