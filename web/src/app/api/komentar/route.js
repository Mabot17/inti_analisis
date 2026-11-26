import { connectDB } from "@/core/db";
import { ok, fail } from "@/core/api_response";
import { wajibLogin } from "@/core/auth";
import { kirimBalasanKePlatform } from "@/server/platforms";
import Komentar from "@/models/Komentar";
import KontenPost from "@/models/KontenPost";
import KontenAntrean from "@/models/KontenAntrean";
import { nextNomor, nextSequence } from "@/models/Counter";

/**
 * What: ambil daftar komentar inbox beserta cuplikan postingan induknya
 * Why: memudahkan admin membaca konteks pertanyaan audiens lintas platform dalam satu halaman
 */
export async function GET(request) {
  const sesi = await wajibLogin(request);
  if (!sesi) return fail("Sesi berakhir atau belum login", 401);

  await connectDB();
  const { searchParams } = new URL(request.url);
  const platform = searchParams.get("platform") || "semua";
  const status = searchParams.get("status") || "semua";
  const limit = Math.min(Math.max(parseInt(searchParams.get("limit") || "40", 10), 1), 100);

  const query = {};
  if (platform !== "semua") query.platform = platform;
  if (status !== "semua") query.komentar_status = status;

  const items = await Komentar.find(query)
    .sort({ komentar_dibuat_pada: -1 })
    .limit(limit)
    .lean();

  const kunciKonten = items.map((k) => ({
    platform: k.platform,
    konten_eksternal_id: k.konten_eksternal_id,
  }));

  let petaPost = new Map();
  if (kunciKonten.length > 0) {
    const posts = await KontenPost.find({ $or: kunciKonten })
      .select("platform konten_eksternal_id konten_judul_caption konten_permalink risalah_kode")
      .lean();
    petaPost = new Map(posts.map((p) => [`${p.platform}:${p.konten_eksternal_id}`, p]));
  }

  const diperkaya = items.map((k) => ({
    ...k,
    konten_induk: petaPost.get(`${k.platform}:${k.konten_eksternal_id}`) || null,
  }));

  return ok({ items: diperkaya, total: diperkaya.length });
}

/**
 * What: ubah status komentar, kirim balasan ke IG/platform, atau angkat komentar ke Kanban produksi Manim
 * Why: mengubah inbox komentar menjadi jalur tindak lanjut komunitas dan ide konten tertutup
 */
export async function PATCH(request) {
  const sesi = await wajibLogin(request);
  if (!sesi) return fail("Sesi berakhir atau belum login", 401);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body JSON tidak valid", 400);
  }

  const platform = String(body?.platform || "");
  const komentarEksternalId = String(body?.komentar_eksternal_id || "");
  if (!platform || !komentarEksternalId) {
    return fail("platform dan komentar_eksternal_id wajib diisi", 400);
  }

  await connectDB();
  const komentar = await Komentar.findOne({
    platform,
    komentar_eksternal_id: komentarEksternalId,
  });
  if (!komentar) {
    return fail("Komentar tidak ditemukan", 404);
  }

  if (body.balasan_teks && String(body.balasan_teks).trim()) {
    const teksBalas = String(body.balasan_teks).trim();
    if (body.kirim_ke_platform === true) {
      try {
        await kirimBalasanKePlatform(platform, komentarEksternalId, teksBalas);
      } catch (err) {
        return fail(err.message, 502);
      }
    }
    komentar.komentar_balasan_teks = teksBalas;
    komentar.komentar_dibalas_pada = new Date();
    komentar.komentar_status = "dibalas";
  }

  if (
    body.komentar_status &&
    ["baru", "dibalas", "ide_konten", "arsip"].includes(body.komentar_status)
  ) {
    komentar.komentar_status = body.komentar_status;
  }

  let antreanBaru = null;
  if (body.angkat_ke_antrean === true) {
    komentar.komentar_status = "ide_konten";
    const kode = await nextNomor("konten_antreans", "ANT-", 4);
    const aid = await nextSequence("konten_antreans_id");
    antreanBaru = await KontenAntrean.create({
      antrean_id: aid,
      antrean_kode: kode,
      antrean_judul:
        String(body.judul_antrean || "").trim() ||
        `Balas @${komentar.pengomentar_username}: ${komentar.komentar_teks.slice(0, 55)}`,
      antrean_status: "ide",
      target_platforms: Array.isArray(body.target_platforms)
        ? body.target_platforms
        : [platform],
      rasio: "9:16",
      sumber_komentar_id: komentar.komentar_id || null,
      skrip_hook: komentar.komentar_teks,
      manim_scene: "balasan_komentar",
    });
  }

  komentar.diperbarui_pada = new Date();
  await komentar.save();

  return ok(
    { komentar: komentar.toObject(), antrean_baru: antreanBaru },
    "Komentar berhasil diperbarui"
  );
}
