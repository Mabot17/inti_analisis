import { muatEnvLokalJikaPerlu } from "@/core/env_loader";

/**
 * What: kirim balasan teks ke satu komentar Instagram lewat Graph API
 * Why: memungkinkan admin membalas komentar audiens langsung dari dashboard Vercel tanpa ekspos token ke klien
 */
export async function balasKomentarInstagram(komentarEksternalId, pesan) {
  muatEnvLokalJikaPerlu();
  const token = process.env.IG_ACCESS_TOKEN;
  if (!token) {
    throw new Error("IG_ACCESS_TOKEN belum dikonfigurasi di server");
  }
  const baseUrl = (process.env.IG_API_BASE_URL || "https://graph.instagram.com").replace(/\/$/, "");
  const versi = (process.env.IG_API_VERSION || "v22.0").replace(/\//g, "");
  const endpoint = baseUrl.includes("graph.facebook.com")
    ? `${baseUrl}/${versi}/${komentarEksternalId}/replies`
    : `${baseUrl}/${komentarEksternalId}/replies`;

  const body = new URLSearchParams({
    message: pesan,
    access_token: token,
  });

  const resp = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  const hasil = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const pesanApi = hasil?.error?.message || `HTTP ${resp.status}`;
    throw new Error(`IG API menolak balasan: ${pesanApi}`);
  }
  return hasil;
}
