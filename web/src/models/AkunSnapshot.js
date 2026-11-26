const mongoose = require("mongoose");

/**
 * What: model rekam harian pertumbuhan akun kanal lintas platform
 * Why: melacak perubahan followers, reach, dan profile_views dari waktu ke waktu
 */
const akunSnapshotSchema = new mongoose.Schema(
  {
    platform: {
      type: String,
      enum: ["instagram", "facebook", "tiktok", "youtube"],
      required: true,
    },
    akun_eksternal_id: { type: String, required: true },
    snapshot_tanggal: { type: String, required: true },
    followers: { type: Number, default: 0 },
    following: { type: Number, default: 0 },
    media_count: { type: Number, default: 0 },
    reach: { type: Number, default: 0 },
    profile_views: { type: Number, default: 0 },
    raw_metrics: { type: mongoose.Schema.Types.Mixed, default: {} },
    dibuat_pada: { type: Date, default: Date.now },
    diperbarui_pada: { type: Date, default: Date.now },
  },
  { versionKey: false, collection: "akun_snapshots" }
);

akunSnapshotSchema.index(
  { platform: 1, akun_eksternal_id: 1, snapshot_tanggal: 1 },
  { unique: true }
);

module.exports = mongoose.models.AkunSnapshot || mongoose.model("AkunSnapshot", akunSnapshotSchema);
