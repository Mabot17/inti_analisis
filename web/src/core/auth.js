import jwt from "jsonwebtoken";
import { cookies } from "next/headers";
import { muatEnvLokalJikaPerlu } from "./env_loader";

export const NAMA_COOKIE_SESI = "inti_session";
const BATAS_COBA_LOGIN = 10;
const JENDELA_MS = 15 * 60 * 1000;
const percobaanLogin = global.__intiLoginLimiter || (global.__intiLoginLimiter = new Map());

/**
 * What: ambil kunci penanda JWT dan tolak fallback lemah bila berjalan di production
 * Why: menjaga keamanan sesi admin tanpa mengandalkan string statis saat aplikasi tayang publik
 */
function ambilJwtSecret() {
  muatEnvLokalJikaPerlu();
  if (process.env.JWT_SECRET) {
    return process.env.JWT_SECRET;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET wajib diisi pada environment production");
  }
  return "inti-analisis-dev-only-secret-jangan-dipakai-di-prod";
}

/**
 * What: periksa batas percobaan login per IP (maksimal 10 kali per 15 menit ala pas-crm)
 * Why: menahan brute force login tanpa memerlukan dependensi eksternal tambahan di serverless
 */
export function cekRateLimitLogin(ip) {
  const kunci = ip || "lokal";
  const sekarang = Date.now();
  const entri = percobaanLogin.get(kunci);
  if (!entri || sekarang - entri.awal > JENDELA_MS) {
    percobaanLogin.set(kunci, { awal: sekarang, jumlah: 1 });
    return { diizinkan: true };
  }
  if (entri.jumlah >= BATAS_COBA_LOGIN) {
    return { diizinkan: false };
  }
  entri.jumlah += 1;
  return { diizinkan: true };
}

/**
 * What: terbitkan JWT sesi admin berlaku 12 jam
 * Why: menyatukan payload sesi user_id, username, nama, dan role di cookie HttpOnly
 */
export function buatTokenSesi(user) {
  const secret = ambilJwtSecret();
  return jwt.sign(
    {
      user_id: user.user_id,
      user_username: user.user_username,
      user_nama: user.user_nama,
      user_role: user.user_role,
    },
    secret,
    { expiresIn: "12h" }
  );
}

/**
 * What: verifikasi JWT sesi dari string token dan kembalikan payload user atau null
 * Why: memisahkan verifikasi kriptografi dari handler route
 */
export function verifikasiTokenSesi(token) {
  if (!token) return null;
  try {
    return jwt.verify(token, ambilJwtSecret());
  } catch {
    return null;
  }
}

/**
 * What: baca sesi admin aktif dari header Authorization atau cookie HttpOnly inti_session
 * Why: memastikan seluruh endpoint privat dan server page memeriksa otentikasi secara seragam
 */
export async function wajibLogin(request = null) {
  let token = null;
  if (request) {
    const authHeader = request.headers.get("authorization") || "";
    if (authHeader.startsWith("Bearer ")) {
      token = authHeader.slice(7).trim();
    }
  }
  if (!token) {
    const cookieStore = await cookies();
    token = cookieStore.get(NAMA_COOKIE_SESI)?.value || null;
  }
  return verifikasiTokenSesi(token);
}
