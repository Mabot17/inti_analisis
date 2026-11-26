import { connectDB } from "@/core/db";
import { ok, fail } from "@/core/api_response";
import { wajibLogin } from "@/core/auth";
import KontenAntrean from "@/models/KontenAntrean";
import { nextNomor, nextSequence } from "@/models/Counter";

const STATUS_VALID = [
  "ide",
  "skrip_siap",
  "siap_render",
  "render_selesai",
  "terbit",
  "dievaluasi",
];

/**
 * What: ambil seluruh item antrean produksi konten & render Manim
 * Why: menyuplai papan Kanban produksi lintas platform (IG, FB, TikTok, YouTube)
 */
export async function GET(request) {
  const sesi = await wajibLogin(request);
  if (!sesi) return fail("Sesi berakhir atau belum login", 401);

  await connectDB();
  const items = await KontenAntrean.find()
    .sort({ diperbarui_pada: -1, antrean_id: -1 })
    .lean();
  return ok({ items, total: items.length });
}

/**
 * What: tambah kartu antrean produksi baru dengan kode berurut ANT-XXXX
 * Why: menampung gagasan risalah atau skrip yang siap dikirim ke worker Manim lokal
 */
export async function POST(request) {
  const sesi = await wajibLogin(request);
  if (!sesi) return fail("Sesi berakhir atau belum login", 401);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body JSON tidak valid", 400);
  }

  const judul = String(body?.antrean_judul || "").trim();
  if (!judul) return fail("Judul antrean wajib diisi", 400);

  await connectDB();
  const antreanId = await nextSequence("konten_antreans_id");
  const antreanKode = await nextNomor("konten_antreans", "ANT-", 4);

  const baru = await KontenAntrean.create({
    antrean_id: antreanId,
    antrean_kode: antreanKode,
    antrean_judul: judul,
    antrean_status: STATUS_VALID.includes(body.antrean_status) ? body.antrean_status : "ide",
    target_platforms:
      Array.isArray(body.target_platforms) && body.target_platforms.length > 0
        ? body.target_platforms
        : ["instagram"],
    rasio: ["9:16", "16:9", "1:1"].includes(body.rasio) ? body.rasio : "9:16",
    risalah_kode: body.risalah_kode ? String(body.risalah_kode).trim() : null,
    skrip_hook: String(body.skrip_hook || ""),
    skrip_isi: String(body.skrip_isi || ""),
    manim_scene: String(body.manim_scene || "kutipan_resonansi"),
    varian_ab: String(body.varian_ab || ""),
  });

  return ok(baru.toObject(), "Kartu antrean produksi dibuat", 201);
}

/**
 * What: geser tahap Kanban atau perbarui detail skrip kartu antrean
 * Why: mengontrol alur dari ide hingga siap_render untuk dieksekusi oleh engine Manim lokal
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

  const kode = String(body?.antrean_kode || "");
  if (!kode) return fail("antrean_kode wajib diisi", 400);

  const update = { diperbarui_pada: new Date() };
  if (body.antrean_status && STATUS_VALID.includes(body.antrean_status)) {
    update.antrean_status = body.antrean_status;
  }
  if (body.skrip_hook !== undefined) update.skrip_hook = String(body.skrip_hook);
  if (body.skrip_isi !== undefined) update.skrip_isi = String(body.skrip_isi);
  if (body.risalah_kode !== undefined) {
    update.risalah_kode = body.risalah_kode ? String(body.risalah_kode).trim() : null;
  }
  if (Array.isArray(body.target_platforms)) update.target_platforms = body.target_platforms;

  await connectDB();
  const hasil = await KontenAntrean.findOneAndUpdate(
    { antrean_kode: kode },
    { $set: update },
    { new: true }
  ).lean();
  if (!hasil) return fail("Kartu antrean tidak ditemukan", 404);
  return ok(hasil, "Antrean produksi diperbarui");
}
