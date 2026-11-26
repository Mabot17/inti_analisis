import { connectDB } from "@/core/db";
import { ok, fail } from "@/core/api_response";
import { wajibLogin } from "@/core/auth";
import KontenPost from "@/models/KontenPost";

/**
 * What: amankan string pencarian sebelum dipakai dalam RegExp MongoDB
 * Why: mencegah kesalahan sintaks atau pola regex berbahaya dari input pengguna (pola pas-crm)
 */
function amanRegex(teks) {
  return teks.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * What: ambil daftar postingan lintas platform dengan paginasi, filter format/risalah, dan pengurutan metrik
 * Why: menjadi sumber data halaman katalog konten dan evaluasi artikel risalah 0000..0091
 */
export async function GET(request) {
  const sesi = await wajibLogin(request);
  if (!sesi) return fail("Sesi berakhir atau belum login", 401);

  await connectDB();
  const { searchParams } = new URL(request.url);
  const platform = searchParams.get("platform") || "semua";
  const format = searchParams.get("format") || "semua";
  const risalah = (searchParams.get("risalah") || "").trim();
  const q = (searchParams.get("q") || "").trim();
  const urut = searchParams.get("urut") || "terbaru";
  const page = Math.max(parseInt(searchParams.get("page") || "1", 10), 1);
  const limit = Math.min(Math.max(parseInt(searchParams.get("limit") || "20", 10), 1), 100);

  const query = {};
  if (platform !== "semua") query.platform = platform;
  if (format !== "semua") query.konten_format = format;
  if (risalah) query.risalah_kode = risalah;
  if (q) {
    query.konten_judul_caption = { $regex: amanRegex(q), $options: "i" };
  }

  const petaUrut = {
    terbaru: { konten_terbit_pada: -1 },
    views: { views: -1, konten_terbit_pada: -1 },
    likes: { likes: -1, konten_terbit_pada: -1 },
    saves: { saves: -1, konten_terbit_pada: -1 },
    komentar: { comments_count: -1, konten_terbit_pada: -1 },
    er: { engagement_rate: -1, konten_terbit_pada: -1 },
  };
  const sortObj = petaUrut[urut] || petaUrut.terbaru;

  const [total, items] = await Promise.all([
    KontenPost.countDocuments(query),
    KontenPost.find(query)
      .sort(sortObj)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
  ]);

  return ok({ items, total, page, limit });
}

/**
 * What: perbarui tautan risalah_kode atau sumber_produksi pada satu postingan secara manual
 * Why: memudahkan admin melengkapi pemetaan konten lama yang belum mencantumkan kode risalah di caption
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
  const eksternalId = String(body?.konten_eksternal_id || "");
  if (!platform || !eksternalId) {
    return fail("platform dan konten_eksternal_id wajib diisi", 400);
  }

  const updateSet = { diperbarui_pada: new Date() };
  if (body.risalah_kode !== undefined) {
    updateSet.risalah_kode = body.risalah_kode ? String(body.risalah_kode).trim() : null;
  }
  if (body.sumber_produksi && ["manim", "remotion", "manual"].includes(body.sumber_produksi)) {
    updateSet.sumber_produksi = body.sumber_produksi;
  }

  await connectDB();
  const hasil = await KontenPost.findOneAndUpdate(
    { platform, konten_eksternal_id: eksternalId },
    { $set: updateSet },
    { new: true }
  ).lean();

  if (!hasil) return fail("Konten tidak ditemukan", 404);
  return ok(hasil, "Metadata konten diperbarui");
}
