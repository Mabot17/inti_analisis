/**
 * What: konstanta domain platform, format konten, dan status alur kerja
 * Why: menjadi sumber kebenaran tunggal label dan warna badge datar tanpa emoji di seluruh UI
 */

export const DAFTAR_PLATFORM = [
  { id: "semua", label: "Semua Platform" },
  { id: "instagram", label: "Instagram" },
  { id: "facebook", label: "Facebook" },
  { id: "tiktok", label: "TikTok" },
  { id: "youtube", label: "YouTube" },
];

export const LABEL_PLATFORM = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  youtube: "YouTube",
};

export const STATUS_KOMENTAR = [
  { id: "baru", label: "Baru Masuk", nada: "waspada" },
  { id: "dibalas", label: "Sudah Dibalas", nada: "sukses" },
  { id: "ide_konten", label: "Jadi Ide Konten", nada: "primer" },
  { id: "arsip", label: "Diarsipkan", nada: "netral" },
];

export const TAHAP_ANTREAN = [
  { id: "ide", label: "Ide / Dari Komentar" },
  { id: "skrip_siap", label: "Skrip Siap" },
  { id: "siap_render", label: "Siap Render Manim" },
  { id: "render_selesai", label: "Render Selesai" },
  { id: "terbit", label: "Terbit Multi-Kanal" },
  { id: "dievaluasi", label: "Dievaluasi" },
];
