const mongoose = require("mongoose");

/**
 * What: model katalog konten lintas platform beserta metrik terstandarisasi dan tautan risalah INTI
 * Why: memungkinkan perbandingan performa IG/FB/TikTok/YouTube serta pelacakan ke korpus 0000..0091
 */
const kontenPostSchema = new mongoose.Schema(
  {
    konten_id: { type: Number, index: true, sparse: true },
    platform: {
      type: String,
      enum: ["instagram", "facebook", "tiktok", "youtube"],
      required: true,
    },
    konten_eksternal_id: { type: String, required: true },
    akun_eksternal_id: { type: String, default: "" },
    konten_format: {
      type: String,
      enum: ["reel", "short", "video", "image", "carousel", "text"],
      default: "reel",
    },
    konten_judul_caption: { type: String, default: "" },
    konten_permalink: { type: String, default: "" },
    konten_terbit_pada: { type: Date, required: true },
    risalah_kode: { type: String, default: null, index: true },
    sumber_produksi: {
      type: String,
      enum: ["manim", "remotion", "manual"],
      default: "manual",
    },
    antrean_id: { type: Number, default: null },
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
    media_url: { type: String, default: "" },
    thumbnail_url: { type: String, default: "" },
    children_media: { type: [mongoose.Schema.Types.Mixed], default: [] },
    arsip_media: { type: mongoose.Schema.Types.Mixed, default: null },
    terakhir_sync_pada: { type: Date, default: null },
    dibuat_pada: { type: Date, default: Date.now },
    diperbarui_pada: { type: Date, default: Date.now },
  },
  { versionKey: false, collection: "konten_posts" }
);

kontenPostSchema.index({ platform: 1, konten_eksternal_id: 1 }, { unique: true });
kontenPostSchema.index({ platform: 1, konten_terbit_pada: -1 });

module.exports = mongoose.models.KontenPost || mongoose.model("KontenPost", kontenPostSchema);
