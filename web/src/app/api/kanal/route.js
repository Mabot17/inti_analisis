import { connectDB } from "@/core/db";
import { ok, fail } from "@/core/api_response";
import { wajibLogin } from "@/core/auth";
import ChannelAkun from "@/models/ChannelAkun";
import ChannelSecret from "@/models/ChannelSecret";
import { ambilKredensialAppIg, bangunRedirectUri } from "@/server/platforms/instagram";

/**
 * What: ambil daftar akun kanal terhubung beserta status masa berlaku token (tanpa pernah mengirim token mentah)
 * Why: menyuplai halaman /kanal dengan status koneksi OAuth dan callback URL yang akurat
 */
export async function GET(request) {
  const sesi = await wajibLogin(request);
  if (!sesi) return fail("Sesi berakhir atau belum login", 401);

  await connectDB();
  const [akuns, secrets] = await Promise.all([
    ChannelAkun.find({ akun_aktif: true }).sort({ platform: 1 }).lean(),
    ChannelSecret.find()
      .select("platform akun_eksternal_id expires_at scopes diperbarui_pada")
      .lean(),
  ]);

  const petaSecret = new Map(
    secrets.map((s) => [`${s.platform}:${s.akun_eksternal_id}`, s])
  );

  const kanalTerhubung = akuns.map((a) => {
    const metaSecret = petaSecret.get(`${a.platform}:${a.akun_eksternal_id}`);
    return {
      ...a,
      token_tersimpan: Boolean(metaSecret),
      token_expires_at: metaSecret?.expires_at || null,
      token_scopes: metaSecret?.scopes || [],
      token_diperbarui_pada: metaSecret?.diperbarui_pada || null,
    };
  });

  const { lengkap } = ambilKredensialAppIg();
  return ok({
    ig_app_siap: lengkap,
    ig_redirect_uri: bangunRedirectUri(request),
    kanal_terhubung: kanalTerhubung,
  });
}
