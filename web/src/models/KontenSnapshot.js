const mongoose = require("mongoose");

/**
 * What: model deret waktu pengukuran metrik per postingan (snapshot historis dan berkala)
 * Why: melacak laju pertumbuhan views, saves, shares, dan komentar dari waktu ke waktu
 */
const kontenSnapshotSchema = new mongoose.Schema(
  {
    platform: {
      type: String,
      enum: ["instagram", "facebook", "tiktok", "youtube"],
      required: true,
    },
    konten_eksternal_id: { type: String, required: true },
    snapshot_jendela: { type: String, default: "manual" },
    snapshot_diambil_pada: { type: Date, required: true },
    views: { type: Number, default: 0 },
    reach: { type: Number, default: 0 },
    likes: { type: Number, default: 0 },
    comments_count: { type: Number, default: 0 },
    shares: { type: Number, default: 0 },
    saves: { type: Number, default: 0 },
    total_interactions: { type: Number, default: 0 },
    watch_time_avg_sec: { type: Number, default: 0 },
    engagement_rate: { type: Number, default: 0 },
    platform_metrics: { type: mongoose.Schema.Types.Mixed, default: {} },
    dibuat_pada: { type: Date, default: Date.now },
    diperbarui_pada: { type: Date, default: Date.now },
  },
  { versionKey: false, collection: "konten_snapshots" }
);

kontenSnapshotSchema.index(
  { platform: 1, konten_eksternal_id: 1, snapshot_diambil_pada: 1 },
  { unique: true }
);

module.exports =
  mongoose.models.KontenSnapshot || mongoose.model("KontenSnapshot", kontenSnapshotSchema);
