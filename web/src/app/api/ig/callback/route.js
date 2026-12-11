import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { wajibLogin } from "@/core/auth";
import {
  bangunRedirectUri,
  simpanKoneksiInstagram,
  tukarKodeOAuthInstagram,
} from "@/server/platforms/instagram";
import { COOKIE_REDIRECT_IG, COOKIE_STATE_IG } from "@/app/api/ig/connect/route";

/**
 * What: tangani redirect callback OAuth Instagram (/api/ig/callback), tukar token 60 hari, dan simpan ke MongoDB
 * Why: menyambungkan akun IG Business ke dashboard secara otomatis tanpa copy-paste token manual
 */
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const errorParam = searchParams.get("error");
  const errorDesc = searchParams.get("error_description") || searchParams.get("error_reason");
  const stateAwal = searchParams.get("state") || "";

  // Bridge OAuth Facebook/Instagram untuk INTI Mesin lokal (http://127.0.0.1:8088)
  // agar dapat memakai Redirect URI HTTPS resmi yang divalidasi Meta
  if (stateAwal.startsWith("fb_lokal:") || stateAwal.startsWith("ig_lokal:")) {
    const targetPath = stateAwal.startsWith("ig_lokal:")
      ? "/api/konektor/instagram/oauth/callback"
      : "/api/konektor/facebook/oauth/callback";
    const lokalUrl = new URL(`http://127.0.0.1:8088${targetPath}`);
    for (const k of ["code", "state", "error", "error_description", "error_reason"]) {
      const val = searchParams.get(k);
      if (val) lokalUrl.searchParams.set(k, val);
    }
    return NextResponse.redirect(lokalUrl.toString());
  }

  const buatRedirect = (status, pesan = "") => {
    const tujuan = new URL("/kanal", request.url);
    tujuan.searchParams.set("ig_status", status);
    if (pesan) tujuan.searchParams.set("ig_pesan", pesan.slice(0, 180));
    const res = NextResponse.redirect(tujuan);
    res.cookies.delete(COOKIE_STATE_IG);
    res.cookies.delete(COOKIE_REDIRECT_IG);
    return res;
  };

  if (errorParam) {
    return buatRedirect("gagal", errorDesc || errorParam);
  }

  const sesi = await wajibLogin(request);
  if (!sesi) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const cookieStore = await cookies();
  const stateTersimpan = cookieStore.get(COOKIE_STATE_IG)?.value;
  const redirectTersimpan = cookieStore.get(COOKIE_REDIRECT_IG)?.value;

  if (!code) {
    return buatRedirect("gagal", "Parameter code OAuth tidak ditemukan dari Meta");
  }
  if (!stateTersimpan || state !== stateTersimpan) {
    return buatRedirect("gagal", "Validasi state OAuth tidak cocok. Ulangi proses koneksi.");
  }

  try {
    const redirectUri = redirectTersimpan || bangunRedirectUri(request);
    const tokenInfo = await tukarKodeOAuthInstagram(code, redirectUri);
    const akun = await simpanKoneksiInstagram(
      tokenInfo.accessToken,
      tokenInfo.userIdAwal,
      tokenInfo.expiresAt,
      tokenInfo.scopes
    );
    return buatRedirect(
      "sukses",
      `Terhubung ke @${akun.akun_username || akun.akun_eksternal_id}`
    );
  } catch (err) {
    return buatRedirect("gagal", err.message || "Gagal menyelesaikan koneksi Instagram");
  }
}
