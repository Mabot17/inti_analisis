const { denganUlang } = require("./lib/konteks");

const MODELS = [
  require("../src/models/Counter").Counter,
  require("../src/models/User"),
  require("../src/models/ChannelAkun"),
  require("../src/models/ChannelSecret"),
  require("../src/models/AkunSnapshot"),
  require("../src/models/KontenPost"),
  require("../src/models/KontenSnapshot"),
  require("../src/models/Komentar"),
  require("../src/models/Audiens"),
  require("../src/models/KontenAntrean"),
];

/**
 * What: definisi migrasi dasar database (pembuatan seluruh koleksi dan indeks dari Mongoose models)
 * Why: idempoten dan non-destruktif sehingga aman dijalankan pada DB dev maupun production
 */
module.exports = {
  versi: "000_base",
  deskripsi: "Buat koleksi dan indeks dasar dari Mongoose models (non-destruktif)",

  async jalankan({ namaDb, log }) {
    log.info(`menerapkan base DB ke "${namaDb}"`);
    for (const Model of MODELS) {
      await denganUlang(() => Model.createCollection().catch(() => {}));
      await denganUlang(() => Model.createIndexes());
      log.ok(`collection "${Model.collection.name}" siap`);
    }
  },
};
