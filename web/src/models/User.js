const mongoose = require("mongoose");

/**
 * What: model pengguna dashboard admin inti_analisis
 * Why: mengontrol akses privat ke data analitik, inbox komentar, dan antrean konten
 */
const userSchema = new mongoose.Schema(
  {
    user_id: { type: Number, index: true, sparse: true },
    user_username: { type: String, required: true, unique: true, trim: true },
    user_nama: { type: String, required: true, trim: true },
    user_password_hash: { type: String, required: true },
    user_role: { type: String, enum: ["admin", "editor"], default: "admin" },
    user_aktif: { type: Boolean, default: true },
    dibuat_pada: { type: Date, default: Date.now },
  },
  { versionKey: false, collection: "users" }
);

module.exports = mongoose.models.User || mongoose.model("User", userSchema);
