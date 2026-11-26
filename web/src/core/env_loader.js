const path = require("path");
const fs = require("fs");
const dotenv = require("dotenv");

let sudahDimuat = false;

/**
 * What: muat variabel env lokal dari web/.env.local atau root ../.env bila belum tersedia di process.env
 * Why: memudahkan pengembangan lokal memakai satu .env repo inti_analisis tanpa menyalin rahasia saat deploy ke Vercel
 */
function muatEnvLokalJikaPerlu() {
  if (sudahDimuat) return;
  sudahDimuat = true;
  if (process.env.VERCEL) return;

  const kandidat = [
    path.resolve(process.cwd(), ".env.local"),
    path.resolve(process.cwd(), ".env"),
    path.resolve(process.cwd(), "..", ".env"),
  ];
  for (const berkas of kandidat) {
    if (fs.existsSync(berkas)) {
      dotenv.config({ path: berkas, override: false });
    }
  }
}

module.exports = { muatEnvLokalJikaPerlu };
