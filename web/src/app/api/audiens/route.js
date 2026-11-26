import { connectDB } from "@/core/db";
import { ok, fail } from "@/core/api_response";
import { wajibLogin } from "@/core/auth";
import Audiens from "@/models/Audiens";

/**
 * What: ambil daftar pembaca aktif lintas platform yang tersimpan di koleksi audiens
 * Why: membantu admin mengenali pengikut yang sering berdiskusi di kolom komentar
 */
export async function GET(request) {
  const sesi = await wajibLogin(request);
  if (!sesi) return fail("Sesi berakhir atau belum login", 401);

  await connectDB();
  const { searchParams } = new URL(request.url);
  const platform = searchParams.get("platform") || "semua";
  const query = platform !== "semua" ? { platform_utama: platform } : {};

  const items = await Audiens.find(query)
    .sort({ total_komentar: -1, terakhir_interaksi_pada: -1 })
    .limit(100)
    .lean();

  return ok({ items, total: items.length });
}

/**
 * What: perbarui catatan personal atau topik minat pada satu profil audiens
 * Why: menyimpan konteks percakapan pembaca secara rapi tanpa duplikasi catatan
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

  const kunci = String(body?.audiens_kunci || "");
  if (!kunci) return fail("audiens_kunci wajib diisi", 400);

  await connectDB();
  const update = { diperbarui_pada: new Date() };
  if (body.catatan !== undefined) update.catatan = String(body.catatan);
  if (Array.isArray(body.topik_minat)) {
    update.topik_minat = body.topik_minat.map((x) => String(x).trim()).filter(Boolean);
  }

  const doc = await Audiens.findOneAndUpdate(
    { audiens_kunci: kunci },
    { $set: update },
    { new: true }
  ).lean();
  if (!doc) return fail("Profil audiens tidak ditemukan", 404);
  return ok(doc, "Catatan audiens disimpan");
}
