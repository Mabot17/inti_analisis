const mongoose = require("mongoose");
const { muatEnvLokalJikaPerlu } = require("../../src/core/env_loader");

/**
 * What: deteksi apakah nama database aman untuk operasi destruktif atau seed demo (*_dev / *_test)
 * Why: meniru pengaman pas-crm agar data produksi tidak pernah tertimpa oleh skrip seed pengembangan
 */
function adalahDbDev(namaDb) {
  return typeof namaDb === "string" && (namaDb.endsWith("_dev") || namaDb.endsWith("_test"));
}

/**
 * What: buat logger konsol seragam untuk skrip update_db
 * Why: memudahkan pelacakan langkah migrasi di terminal lokal maupun CI
 */
function buatLogger(prefix) {
  return {
    info: (msg) => console.log(`${prefix} ${msg}`),
    warn: (msg) => console.log(`${prefix} [PERINGATAN] ${msg}`),
    ok: (msg) => console.log(`${prefix} [OK] ${msg}`),
  };
}

/**
 * What: jalankan fungsi asinkron dengan retry otomatis jika koneksi Atlas terputus sementara
 * Why: mengadopsi ketahanan koneksi pas-crm pada jaringan pengembang yang sensitif ECONNRESET
 */
async function denganUlang(fn, maksUlang = 3) {
  let galatTerakhir;
  for (let i = 1; i <= maksUlang; i += 1) {
    try {
      return await fn();
    } catch (err) {
      galatTerakhir = err;
      if (i < maksUlang) {
        await new Promise((r) => setTimeout(r, 700 * i));
      }
    }
  }
  throw galatTerakhir;
}

/**
 * What: buka koneksi Mongoose untuk runner migrasi update_db
 * Why: memusatkan koneksi DB dari env tanpa mencetak kredensial
 */
async function konek() {
  muatEnvLokalJikaPerlu();
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI belum diisi di .env");
  }
  const dbName = process.env.MONGODB_DB_NAME || "inti_analisis_dev";
  await denganUlang(
    () =>
      mongoose.connect(uri, {
        dbName,
        maxPoolSize: 3,
        minPoolSize: 1,
        serverSelectionTimeoutMS: 15000,
      }),
    3
  );
  return {
    db: mongoose.connection.db,
    namaDb: mongoose.connection.name,
    putus: () => mongoose.disconnect(),
  };
}

module.exports = { adalahDbDev, buatLogger, denganUlang, konek };
