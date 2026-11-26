import { ok } from "@/core/api_response";
import { NAMA_COOKIE_SESI } from "@/core/auth";

/**
 * What: hapus cookie sesi admin saat pengguna keluar dari dashboard
 * Why: memastikan token JWT sesi dibersihkan dari peramban
 */
export async function POST(request) {
  const apakahHttps =
    request.headers.get("x-forwarded-proto") === "https" ||
    request.url.startsWith("https://");
  const res = ok(null, "Logout berhasil");
  res.cookies.set(NAMA_COOKIE_SESI, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: apakahHttps,
    path: "/",
    maxAge: 0,
  });
  return res;
}
