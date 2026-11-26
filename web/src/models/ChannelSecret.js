const mongoose = require("mongoose");

/**
 * What: koleksi privat server-side untuk menyimpan token OAuth kanal media sosial (terpisah dari channel_akuns)
 * Why: mencegah kebocoran access_token ke klien karena /api/dashboard dan /api/kanal hanya membaca channel_akuns
 */
const channelSecretSchema = new mongoose.Schema(
  {
    platform: {
      type: String,
      enum: ["instagram", "facebook", "tiktok", "youtube"],
      required: true,
    },
    akun_eksternal_id: { type: String, required: true },
    access_token: { type: String, required: true },
    token_tipe: { type: String, default: "bearer" },
    expires_at: { type: Date, default: null },
    scopes: { type: [String], default: [] },
    dibuat_pada: { type: Date, default: Date.now },
    diperbarui_pada: { type: Date, default: Date.now },
  },
  { versionKey: false, collection: "channel_secrets" }
);

channelSecretSchema.index({ platform: 1, akun_eksternal_id: 1 }, { unique: true });

module.exports =
  mongoose.models.ChannelSecret || mongoose.model("ChannelSecret", channelSecretSchema);
