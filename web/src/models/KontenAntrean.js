const mongoose = require("mongoose");

/**
 * What: model papan Kanban antrean produksi konten (Manim/Remotion) lintas platform
 * Why: menghubungkan ide dari komentar atau risalah langsung ke worker render lokal dan evaluasi hasil
 */
const kontenAntreanSchema = new mongoose.Schema(
  {
    antrean_id: { type: Number, index: true, sparse: true },
    antrean_kode: { type: String, required: true, unique: true },
    antrean_judul: { type: String, required: true, trim: true },
    antrean_status: {
      type: String,
      enum: ["ide", "skrip_siap", "siap_render", "render_selesai", "terbit", "dievaluasi"],
      default: "ide",
      index: true,
    },
    target_platforms: {
      type: [String],
      default: ["instagram"],
    },
    rasio: { type: String, enum: ["9:16", "16:9", "1:1"], default: "9:16" },
    risalah_kode: { type: String, default: null },
    sumber_komentar_id: { type: Number, default: null },
    skrip_hook: { type: String, default: "" },
    skrip_isi: { type: String, default: "" },
    manim_scene: { type: String, default: "kutipan_resonansi" },
    output_berkas_lokal: { type: String, default: "" },
    varian_ab: { type: String, default: "" },
    dibuat_pada: { type: Date, default: Date.now },
    diperbarui_pada: { type: Date, default: Date.now },
  },
  { versionKey: false, collection: "konten_antreans" }
);

module.exports =
  mongoose.models.KontenAntrean || mongoose.model("KontenAntrean", kontenAntreanSchema);
