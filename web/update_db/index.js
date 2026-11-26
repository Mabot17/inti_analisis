const fs = require("fs");
const path = require("path");
const { konek, buatLogger, adalahDbDev } = require("./lib/konteks");

const POLA_FILE = /^(\d{3})_([a-z0-9_]+)\.js$/;

/**
 * What: baca flag CLI (--seed, --force, --only=...) untuk runner migrasi update_db
 * Why: mengendalikan eksekusi migrasi idempoten dan seed dev dari terminal
 */
function bacaArgumen() {
  const a = { seed: false, force: false, only: null };
  for (const m of process.argv.slice(2)) {
    if (m === "--seed") a.seed = true;
    else if (m === "--force") a.force = true;
    else if (m.startsWith("--only=")) a.only = m.slice(7);
  }
  return a;
}

/**
 * What: muat dan urutkan seluruh skrip migrasi bernomor NNN_nama.js di folder update_db
 * Why: menjamin urutan penerapan skema deterministik lintas lingkungan
 */
function muatSkrip() {
  return fs
    .readdirSync(__dirname)
    .filter((n) => POLA_FILE.test(n))
    .sort()
    .map((nama) => {
      const isi = require(path.join(__dirname, nama));
      if (typeof isi?.jalankan !== "function" || !isi.versi) {
        throw new Error(`Berkas ${nama} tidak valid: wajib export { versi, jalankan() }`);
      }
      return {
        namaBerkas: nama,
        versi: isi.versi,
        deskripsi: isi.deskripsi || "",
        adalahSeed: isi.bolehDiulang === true,
        jalankan: isi.jalankan,
      };
    });
}

/**
 * What: jalankan migrasi yang belum tercatat di update_db_history serta opsional seed pada DB *_dev
 * Why: mengadopsi langsung pola migrasi aman pas-crm
 */
async function main() {
  const argumen = bacaArgumen();
  const log = buatLogger("[db]");
  const { db, namaDb, putus } = await konek();

  try {
    log.info(`terkoneksi ke database "${namaDb}"`);
    log[adalahDbDev(namaDb) ? "warn" : "info"](
      adalahDbDev(namaDb)
        ? "ini database DEV - aman untuk seed."
        : "BUKAN database dev - operasi seed/destruktif akan ditolak."
    );

    const riwayat = db.collection("update_db_history");
    const sudah = new Set((await riwayat.find({}).toArray()).map((d) => d.versi));

    let pilihan = muatSkrip();
    if (argumen.only) {
      pilihan = pilihan.filter((s) => s.versi.startsWith(argumen.only));
      if (pilihan.length === 0) {
        throw new Error(`Tidak ada skrip yang cocok dengan --only=${argumen.only}`);
      }
    }

    const akanJalan = pilihan.filter((s) => !s.adalahSeed && (argumen.force || !sudah.has(s.versi)));
    if (argumen.seed) {
      akanJalan.push(...pilihan.filter((s) => s.adalahSeed));
    }

    if (akanJalan.length === 0) {
      log.ok("Tidak ada perubahan. Database sudah sesuai.");
      return;
    }

    for (const skrip of akanJalan) {
      const mulai = Date.now();
      log.info(`menjalankan ${skrip.versi} - ${skrip.deskripsi}`);
      await skrip.jalankan({ db, namaDb, log });
      log.ok(`${skrip.versi} selesai (${Date.now() - mulai} ms)`);
      await riwayat.updateOne(
        { versi: skrip.versi },
        {
          $set: {
            versi: skrip.versi,
            nama_berkas: skrip.namaBerkas,
            kelompok: skrip.adalahSeed ? "seed" : "migrasi",
            deskripsi: skrip.deskripsi,
            diperbarui_pada: new Date(),
          },
          $inc: { dijalankan: 1 },
        },
        { upsert: true }
      );
    }
    log.ok(`${akanJalan.length} skrip selesai. Database "${namaDb}" siap.`);
  } finally {
    await putus();
  }
}

main().catch((err) => {
  console.error("\n[db] GAGAL:", err.message);
  process.exit(1);
});
