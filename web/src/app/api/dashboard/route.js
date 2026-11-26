import { connectDB } from "@/core/db";
import { ok, fail } from "@/core/api_response";
import { wajibLogin } from "@/core/auth";
import KontenPost from "@/models/KontenPost";
import Komentar from "@/models/Komentar";
import Audiens from "@/models/Audiens";
import KontenAntrean from "@/models/KontenAntrean";
import ChannelAkun from "@/models/ChannelAkun";

/**
 * What: hitung seluruh angka KPI, grafik tren, komposisi platform/format, dan top konten lewat MongoDB aggregation
 * Why: mengikuti prinsip pas-crm agar server menghitung agregasi langsung di MongoDB tanpa memuat seluruh dokumen ke memori
 */
export async function GET(request) {
  const sesi = await wajibLogin(request);
  if (!sesi) return fail("Sesi berakhir atau belum login", 401);

  await connectDB();
  const { searchParams } = new URL(request.url);
  const platform = searchParams.get("platform") || "semua";
  const filterPost = platform !== "semua" ? { platform } : {};
  const filterKomentar = platform !== "semua" ? { platform } : {};

  const [
    ringkasanArr,
    perPlatform,
    perFormat,
    topKonten,
    trenTerbaru,
    komentarBaru,
    totalAudiens,
    antreanAktif,
    akunList,
  ] = await Promise.all([
    KontenPost.aggregate([
      { $match: filterPost },
      {
        $group: {
          _id: null,
          total_konten: { $sum: 1 },
          total_views: { $sum: "$views" },
          total_reach: { $sum: "$reach" },
          total_likes: { $sum: "$likes" },
          total_comments: { $sum: "$comments_count" },
          total_shares: { $sum: "$shares" },
          total_saves: { $sum: "$saves" },
          rata_er: { $avg: "$engagement_rate" },
          rata_watch_sec: { $avg: "$watch_time_avg_sec" },
        },
      },
    ]),
    KontenPost.aggregate([
      {
        $group: {
          _id: "$platform",
          total_konten: { $sum: 1 },
          total_views: { $sum: "$views" },
          total_likes: { $sum: "$likes" },
          total_saves: { $sum: "$saves" },
          total_shares: { $sum: "$shares" },
        },
      },
      { $sort: { total_views: -1 } },
    ]),
    KontenPost.aggregate([
      { $match: filterPost },
      {
        $group: {
          _id: "$konten_format",
          jumlah: { $sum: 1 },
          total_views: { $sum: "$views" },
          total_saves: { $sum: "$saves" },
        },
      },
      { $sort: { total_views: -1 } },
    ]),
    KontenPost.find(filterPost)
      .sort({ views: -1, saves: -1, likes: -1 })
      .limit(6)
      .select(
        "konten_id platform konten_eksternal_id konten_format konten_judul_caption konten_permalink konten_terbit_pada risalah_kode views reach likes comments_count shares saves watch_time_avg_sec engagement_rate"
      )
      .lean(),
    KontenPost.find(filterPost)
      .sort({ konten_terbit_pada: -1 })
      .limit(12)
      .select(
        "konten_eksternal_id platform konten_judul_caption konten_terbit_pada views reach likes saves shares"
      )
      .lean(),
    Komentar.countDocuments({ ...filterKomentar, komentar_status: "baru" }),
    Audiens.countDocuments(),
    KontenAntrean.countDocuments({
      antrean_status: { $in: ["ide", "skrip_siap", "siap_render", "render_selesai"] },
    }),
    ChannelAkun.find({ akun_aktif: true }).lean(),
  ]);

  const ringkasan = ringkasanArr[0] || {
    total_konten: 0,
    total_views: 0,
    total_reach: 0,
    total_likes: 0,
    total_comments: 0,
    total_shares: 0,
    total_saves: 0,
    rata_er: 0,
    rata_watch_sec: 0,
  };

  return ok({
    platform,
    ringkasan: {
      total_konten: ringkasan.total_konten || 0,
      total_views: ringkasan.total_views || 0,
      total_reach: ringkasan.total_reach || 0,
      total_likes: ringkasan.total_likes || 0,
      total_comments: ringkasan.total_comments || 0,
      total_shares: ringkasan.total_shares || 0,
      total_saves: ringkasan.total_saves || 0,
      rata_er: Number((ringkasan.rata_er || 0).toFixed(2)),
      rata_watch_sec: Number((ringkasan.rata_watch_sec || 0).toFixed(2)),
      komentar_baru: komentarBaru,
      total_audiens: totalAudiens,
      antrean_aktif: antreanAktif,
    },
    per_platform: perPlatform,
    per_format: perFormat,
    top_konten: topKonten,
    tren_terbaru: [...trenTerbaru].reverse(),
    akun_terhubung: akunList,
  });
}
