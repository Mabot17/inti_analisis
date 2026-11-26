import fs from "node:fs";
import path from "node:path";
import { connectDB } from "@/core/db";
import { ok, fail } from "@/core/api_response";
import { wajibLogin } from "@/core/auth";
import { cariVaultRoot } from "@/core/vault_path";
import KontenPost from "@/models/KontenPost";

export const runtime = "nodejs";

/**
 * What: amankan string pencarian sebelum dipakai dalam RegExp MongoDB
 * Why: mencegah kesalahan sintaks atau pola regex berbahaya dari input pengguna
 */
function amanRegex(teks) {
  return teks.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * What: ambil daftar item Media Vault berikut ringkasan kapasitas dan ketersediaan berkas lokal
 * Why: menyuplai halaman Card List Video /vault agar bisa memutar MP4 lokal maupun pratinjau metadata di Vercel
 */
export async function GET(request) {
  const sesi = await wajibLogin(request);
  if (!sesi) return fail("Sesi berakhir atau belum login", 401);

  await connectDB();
  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status") || "tersimpan";
  const platform = searchParams.get("platform") || "semua";
  const format = searchParams.get("format") || "semua";
  const q = (searchParams.get("q") || "").trim();
  const urut = searchParams.get("urut") || "terbaru";
  const page = Math.max(parseInt(searchParams.get("page") || "1", 10), 1);
  const limit = Math.min(Math.max(parseInt(searchParams.get("limit") || "18", 10), 1), 60);

  const queryDasar = {};
  if (platform !== "semua") queryDasar.platform = platform;
  if (format !== "semua") queryDasar.konten_format = format;
  if (q) {
    const regexAman = amanRegex(q);
    queryDasar.$or = [
      { konten_judul_caption: { $regex: regexAman, $options: "i" } },
      { risalah_kode: { $regex: regexAman, $options: "i" } },
      { konten_eksternal_id: { $regex: regexAman, $options: "i" } },
    ];
  }

  const query = { ...queryDasar };
  if (status === "tersimpan") {
    query["arsip_media.status"] = "tersimpan";
  } else if (status === "belum") {
    query["arsip_media.status"] = { $ne: "tersimpan" };
  }

  const petaUrut = {
    terbaru: { konten_terbit_pada: -1 },
    diarsip: { "arsip_media.diarsip_pada": -1, konten_terbit_pada: -1 },
    views: { views: -1, konten_terbit_pada: -1 },
    likes: { likes: -1, konten_terbit_pada: -1 },
    ukuran: { "arsip_media.ukuran_bytes": -1, konten_terbit_pada: -1 },
  };
  const sortObj = petaUrut[urut] || petaUrut.terbaru;

  const [total, itemsMentah, totalSemuaKonten, aggRingkasan] = await Promise.all([
    KontenPost.countDocuments(query),
    KontenPost.find(query)
      .sort(sortObj)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    KontenPost.countDocuments({}),
    KontenPost.aggregate([
      { $match: { "arsip_media.status": "tersimpan" } },
      {
        $group: {
          _id: null,
          total_tersimpan: { $sum: 1 },
          total_bytes: { $sum: { $ifNull: ["$arsip_media.ukuran_bytes", 0] } },
          total_yt_dlp: {
            $sum: { $cond: [{ $eq: ["$arsip_media.metode", "yt_dlp"] }, 1, 0] },
          },
          total_graph_api: {
            $sum: { $cond: [{ $eq: ["$arsip_media.metode", "graph_api"] }, 1, 0] },
          },
        },
      },
    ]),
  ]);

  const vaultRoot = cariVaultRoot();
  const berkasLokalRootAda = fs.existsSync(vaultRoot);

  const items = itemsMentah.map((doc) => {
    const arsip = doc.arsip_media || null;
    const namaFolder = arsip?.nama_folder || "";
    const namaBerkas = arsip?.nama_berkas_utama || "";
    const thumbBerkas = arsip?.thumb_berkas || "";
    const slideBerkas = Array.isArray(arsip?.slide_berkas) ? arsip.slide_berkas : [];

    const jalurUtama =
      berkasLokalRootAda && namaFolder && namaBerkas
        ? path.join(vaultRoot, doc.platform, namaFolder, namaBerkas)
        : "";
    const jalurThumb =
      berkasLokalRootAda && namaFolder && thumbBerkas
        ? path.join(vaultRoot, doc.platform, namaFolder, thumbBerkas)
        : "";

    const apakahBerkasLokalAda = Boolean(jalurUtama && fs.existsSync(jalurUtama));
    const apakahThumbLokalAda = Boolean(jalurThumb && fs.existsSync(jalurThumb));

    const mediaLokalUrl =
      apakahBerkasLokalAda && namaFolder && namaBerkas
        ? `/api/vault/media/${encodeURIComponent(doc.platform)}/${encodeURIComponent(
            namaFolder
          )}/${encodeURIComponent(namaBerkas)}`
        : null;
    const thumbLokalUrl =
      apakahThumbLokalAda && namaFolder && thumbBerkas
        ? `/api/vault/media/${encodeURIComponent(doc.platform)}/${encodeURIComponent(
            namaFolder
          )}/${encodeURIComponent(thumbBerkas)}`
        : null;
    const slideLokalUrls =
      berkasLokalRootAda && namaFolder
        ? slideBerkas
            .filter((nama) => fs.existsSync(path.join(vaultRoot, doc.platform, namaFolder, nama)))
            .map(
              (nama) =>
                `/api/vault/media/${encodeURIComponent(doc.platform)}/${encodeURIComponent(
                  namaFolder
                )}/${encodeURIComponent(nama)}`
            )
        : [];

    return {
      ...doc,
      apakah_berkas_lokal_ada: apakahBerkasLokalAda,
      apakah_thumb_lokal_ada: apakahThumbLokalAda,
      media_lokal_url: mediaLokalUrl,
      thumb_lokal_url: thumbLokalUrl,
      slide_lokal_urls: slideLokalUrls,
    };
  });

  const stat = aggRingkasan[0] || {
    total_tersimpan: 0,
    total_bytes: 0,
    total_yt_dlp: 0,
    total_graph_api: 0,
  };

  return ok({
    items,
    total,
    page,
    limit,
    ringkasan: {
      total_konten: totalSemuaKonten,
      total_tersimpan: stat.total_tersimpan || 0,
      total_belum: Math.max((totalSemuaKonten || 0) - (stat.total_tersimpan || 0), 0),
      total_bytes: stat.total_bytes || 0,
      total_yt_dlp: stat.total_yt_dlp || 0,
      total_graph_api: stat.total_graph_api || 0,
      mode_lokal: berkasLokalRootAda,
    },
  });
}
