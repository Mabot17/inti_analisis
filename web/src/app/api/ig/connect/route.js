import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { fail } from "@/core/api_response";
import { wajibLogin } from "@/core/auth";
import { ambilKredensialAppIg, bangunRedirectUri } from "@/server/platforms/instagram";

export const COOKIE_STATE_IG = "inti_ig_oauth_state";
export const COOKIE_REDIRECT_IG = "inti_ig_oauth_redirect";

const SCOPES_IG = [
  "instagram_business_basic",
  "instagram_business_manage_insights",
  "instagram_business_manage_comments",
  "instagram_business_content_publish",
].join(",");

/**
 * What: mulai alur OAuth Instagram API with Instagram Login dan arahkan admin ke dialog izin Meta
 * Why: memproteksi state CSRF lewat cookie HttpOnly sebelum memanggil api.instagram.com/oauth/authorize
 */
export async function GET(request) {
  const sesi = await wajibLogin(request);
  if (!sesi) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const { appId, lengkap } = ambilKredensialAppIg();
  if (!lengkap) {
    return fail(
      "IG_APP_ID dan IG_APP_SECRET belum diset di environment server",
      500
    );
  }

  const redirectUri = bangunRedirectUri(request);
  const state = crypto.randomBytes(24).toString("base64url");

  const authParams = new URLSearchParams({
    enable_fb_login: "0",
    force_authentication: "1",
    client_id: appId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: SCOPES_IG,
    state,
  });

  const tujuan = `https://www.instagram.com/oauth/authorize?${authParams.toString()}`;
  const res = NextResponse.redirect(tujuan);
  const apakahHttps =
    request.headers.get("x-forwarded-proto") === "https" ||
    request.url.startsWith("https://");

  const opsiCookie = {
    httpOnly: true,
    sameSite: "lax",
    secure: apakahHttps,
    path: "/",
    maxAge: 60 * 10,
  };
  res.cookies.set(COOKIE_STATE_IG, state, opsiCookie);
  res.cookies.set(COOKIE_REDIRECT_IG, redirectUri, opsiCookie);
  return res;
}
