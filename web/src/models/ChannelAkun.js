const mongoose = require("mongoose");

/**
 * What: model akun kanal media sosial lintas platform (Instagram, Facebook, TikTok, YouTube)
 * Why: menyatukan daftar akun terhubung dan ringkasan profil terbarunya
 */
const channelAkunSchema = new mongoose.Schema(
  {
    akun_id: { type: Number, index: true, sparse: true },
    platform: {
      type: String,
      enum: ["instagram", "facebook", "tiktok", "youtube"],
      required: true,
    },
    akun_eksternal_id: { type: String, required: true },
    akun_username: { type: String, default: "" },
    akun_nama: { type: String, default: "" },
    followers: { type: Number, default: 0 },
    following: { type: Number, default: 0 },
    media_count: { type: Number, default: 0 },
    raw_metrics: { type: mongoose.Schema.Types.Mixed, default: {} },
    akun_aktif: { type: Boolean, default: true },
    akun_terakhir_sync: { type: Date, default: null },
    dibuat_pada: { type: Date, default: Date.now },
    diperbarui_pada: { type: Date, default: Date.now },
  },
  { versionKey: false, collection: "channel_akuns" }
);

channelAkunSchema.index({ platform: 1, akun_eksternal_id: 1 }, { unique: true });

module.exports = mongoose.models.ChannelAkun || mongoose.model("ChannelAkun", channelAkunSchema);
