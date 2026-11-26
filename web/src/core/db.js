const mongoose = require("mongoose");
const { muatEnvLokalJikaPerlu } = require("./env_loader");

const cached = global.__intiMongoose || (global.__intiMongoose = { conn: null, promise: null });

/**
 * What: buka atau gunakan ulang koneksi MongoDB Atlas dengan pool kecil yang aman di serverless
 * Why: mewarisi konfigurasi pas-crm (maxPoolSize=3) agar bebas ECONNRESET dan tidak memboroskan slot Atlas gratis
 */
async function connectDB() {
  muatEnvLokalJikaPerlu();
  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI belum diset pada environment");
  }

  const dbName = process.env.MONGODB_DB_NAME || "inti_analisis_dev";
  if (!cached.promise) {
    cached.promise = mongoose
      .connect(uri, {
        dbName,
        maxPoolSize: 3,
        minPoolSize: 1,
        serverSelectionTimeoutMS: 15000,
      })
      .then((m) => m)
      .catch((err) => {
        cached.promise = null;
        throw err;
      });
  }

  cached.conn = await cached.promise;
  return cached.conn;
}

module.exports = { connectDB };
