const mongoose = require("mongoose");

/**
 * What: model komentar audiens lintas platform lengkap dengan status CRM dan balasan
 * Why: menyatukan komentar dan replies menjadi inbox terpadu yang dapat ditindaklanjuti menjadi ide konten
 */
const komentarSchema = new mongoose.Schema(
  {
    komentar_id: { type: Number, index: true, sparse: true },
    platform: {
      type: String,
      enum: ["instagram", "facebook", "tiktok", "youtube"],
      required: true,
    },
    komentar_eksternal_id: { type: String, required: true },
    konten_eksternal_id: { type: String, required: true },
    parent_komentar_eksternal_id: { type: String, default: null },
    pengomentar_username: { type: String, default: "" },
    pengomentar_eksternal_id: { type: String, default: null },
    komentar_teks: { type: String, default: "" },
    komentar_likes_count: { type: Number, default: 0 },
    komentar_dibuat_pada: { type: Date, required: true },
    komentar_status: {
      type: String,
      enum: ["baru", "dibalas", "ide_konten", "arsip"],
      default: "baru",
      index: true,
    },
    komentar_balasan_teks: { type: String, default: null },
    komentar_dibalas_pada: { type: Date, default: null },
    dibuat_pada: { type: Date, default: Date.now },
    diperbarui_pada: { type: Date, default: Date.now },
  },
  { versionKey: false, collection: "komentars" }
);

komentarSchema.index({ platform: 1, komentar_eksternal_id: 1 }, { unique: true });
komentarSchema.index({ platform: 1, konten_eksternal_id: 1 });

module.exports = mongoose.models.Komentar || mongoose.model("Komentar", komentarSchema);
