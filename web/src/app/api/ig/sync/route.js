import { ok, fail } from "@/core/api_response";
import { wajibLogin } from "@/core/auth";
import { sinkronInstagramRingkas } from "@/server/platforms/instagram";

/**
 * What: picu sinkronisasi profil, media terbaru, insights, dan komentar Instagram dari server Next.js
 * Why: memungkinkan admin menarik data IG terbaru langsung lewat satu klik di halaman Koneksi Kanal
 */
export async function POST(request) {
  const sesi = await wajibLogin(request);
  if (!sesi) return fail("Sesi berakhir atau belum login", 401);

  try {
    const ringkasan = await sinkronInstagramRingkas(20);
    return ok(ringkasan, "Sinkronisasi Instagram selesai");
  } catch (err) {
    return fail(err.message || "Gagal menyinkronkan data Instagram", 502);
  }
}
