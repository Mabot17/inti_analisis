const mongoose = require("mongoose");

/**
 * What: model profil pembaca/audiens aktif yang sering berdialog melalui komentar
 * Why: menyimpan riwayat interaksi pembaca agar tanggapan tetap konsisten dan personal seperti CRM
 */
const audiensSchema = new mongoose.Schema(
  {
    audiens_id: { type: Number, index: true, sparse: true },
    audiens_kunci: { type: String, required: true, unique: true },
    audiens_nama_tampil: { type: String, required: true },
    platform_utama: {
      type: String,
      enum: ["instagram", "facebook", "tiktok", "youtube"],
      default: "instagram",
    },
    total_komentar: { type: Number, default: 0 },
    terakhir_interaksi_pada: { type: Date, default: null },
    catatan: { type: String, default: "" },
    topik_minat: { type: [String], default: [] },
    dibuat_pada: { type: Date, default: Date.now },
    diperbarui_pada: { type: Date, default: Date.now },
  },
  { versionKey: false, collection: "audiens" }
);

module.exports = mongoose.models.Audiens || mongoose.model("Audiens", audiensSchema);
