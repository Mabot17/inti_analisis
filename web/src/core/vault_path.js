import fs from "node:fs";
import path from "node:path";

/**
 * What: temukan jalur root folder Media Vault lokal yang ditulis oleh engine Python
 * Why: Next.js dapat berjalan dari folder web/ maupun akar repositori inti_analisis dan mendukung jalur arsip utama maupun lama
 */
export function cariVaultRoot() {
  const kandidat = [
    path.resolve(process.cwd(), "..", "engine", "arsip", "vault"),
    path.resolve(process.cwd(), "engine", "arsip", "vault"),
    path.resolve(process.cwd(), "..", "engine", "inti_outputs", "vault"),
    path.resolve(process.cwd(), "engine", "inti_outputs", "vault"),
  ];
  for (const jalur of kandidat) {
    if (fs.existsSync(jalur)) return jalur;
  }
  return kandidat[0];
}
