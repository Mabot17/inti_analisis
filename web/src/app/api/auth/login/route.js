import bcrypt from "bcryptjs";
import { connectDB } from "@/core/db";
import { ok, fail } from "@/core/api_response";
import {
  buatTokenSesi,
  cekRateLimitLogin,
  NAMA_COOKIE_SESI,
  wajibLogin,
} from "@/core/auth";
import User from "@/models/User";

/**
 * What: verifikasi sesi admin aktif untuk halaman atau pengecekan klien
 * Why: mengembalikan identitas admin yang login tanpa mengekspos hash kata sandi
 */
export async function GET(request) {
  const sesi = await wajibLogin(request);
  if (!sesi) {
    return fail("Belum login", 401);
  }
  return ok({ user: sesi }, "Sesi aktif");
}

/**
 * What: otentikasi admin menggunakan username dan kata sandi dengan pembatasan percobaan IP
 * Why: menerbitkan cookie sesi HttpOnly agar panggilan API berikutnya tervalidasi aman di server
 */
export async function POST(request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "lokal";
  const batas = cekRateLimitLogin(ip);
  if (!batas.diizinkan) {
    return fail("Terlalu banyak percobaan login. Coba lagi dalam 15 menit.", 429);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Format JSON login tidak valid", 400);
  }

  const username = String(body?.username || "").trim();
  const password = String(body?.password || "");
  if (!username || !password) {
    return fail("Username dan kata sandi wajib diisi", 400);
  }

  await connectDB();
  const user = await User.findOne({ user_username: username }).lean();
  if (!user || !user.user_aktif) {
    return fail("Username atau kata sandi salah", 401);
  }

  const cocok = await bcrypt.compare(password, user.user_password_hash);
  if (!cocok) {
    return fail("Username atau kata sandi salah", 401);
  }

  const token = buatTokenSesi(user);
  const res = ok(
    {
      user: {
        user_id: user.user_id,
        user_username: user.user_username,
        user_nama: user.user_nama,
        user_role: user.user_role,
      },
    },
    "Login berhasil"
  );

  const apakahHttps =
    request.headers.get("x-forwarded-proto") === "https" ||
    request.url.startsWith("https://");

  res.cookies.set(NAMA_COOKIE_SESI, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: apakahHttps,
    path: "/",
    maxAge: 60 * 60 * 12,
  });
  return res;
}
