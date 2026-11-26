import { muatEnvLokalJikaPerlu } from "@/core/env_loader";
import { connectDB } from "@/core/db";
import ChannelSecret from "@/models/ChannelSecret";
import ChannelAkun from "@/models/ChannelAkun";
import AkunSnapshot from "@/models/AkunSnapshot";
import KontenPost from "@/models/KontenPost";
import KontenSnapshot from "@/models/KontenSnapshot";
import Komentar from "@/models/Komentar";
import Audiens from "@/models/Audiens";
import { nextSequence } from "@/models/Counter";

const RE_RISALAH = /(?:INTI\s*[-–]\s*|risalah\s+|intisatu\.com\/(?:baca\/)?)(0\d{3})\b/i;

/**
 * What: deteksi kode risalah 4 digit (mis. 0014) dari caption untuk tautan otomatis ke korpus INTI
 * Why: menyamakan perilaku pemetaan risalah antara sync server Next.js dan engine Python lokal
 */
function deteksiRisalahKode(teks) {
  if (!teks) return null;
  const cocok = RE_RISALAH.exec(teks);
  return cocok ? cocok[1] : null;
}

/**
 * What: hitung persentase engagement rate aman dari metrik postingan
 * Why: menjaga konsistensi perhitungan ER% di server web
 */
function hitungEr(reach, views, totalInteractions, likes, comments, shares, saves) {
  const dasar = reach > 0 ? reach : views;
  if (dasar <= 0) return 0;
  const total =
    totalInteractions > 0 ? totalInteractions : likes + comments + shares + saves;
  return Number(((total / dasar) * 100).toFixed(2));
}

/**
 * What: bangun Redirect URI OAuth Instagram secara deterministik dari env atau host request aktif
 * Why: mendukung domain Vercel bawaan maupun domain kustom ruang.intisatu.com dengan tepat
 */
export function bangunRedirectUri(request) {
  muatEnvLokalJikaPerlu();
  if (process.env.IG_REDIRECT_URI) {
    return process.env.IG_REDIRECT_URI.trim();
  }
  const urlObj = new URL(request.url);
  const proto = request.headers.get("x-forwarded-proto") || urlObj.protocol.replace(":", "");
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || urlObj.host;
  return `${proto}://${host}/auth/callback`;
}

/**
 * What: ambil kredensial Instagram App ID dan App Secret dari environment server
 * Why: memusatkan validasi konfigurasi OAuth sebelum memulai atau menukar kode Instagram
 */
export function ambilKredensialAppIg() {
  muatEnvLokalJikaPerlu();
  const appId = (process.env.IG_APP_ID || "").trim();
  const appSecret = (process.env.IG_APP_SECRET || "").trim();
  return { appId, appSecret, lengkap: Boolean(appId && appSecret) };
}

/**
 * What: ambil token aktif Instagram dari koleksi ChannelSecret di MongoDB atau fallback ke env
 * Why: memungkinkan token OAuth 60 hari dari callback langsung dipakai tanpa edit ulang env Vercel
 */
export async function ambilAksesInstagram(userIdOpsional = null) {
  muatEnvLokalJikaPerlu();
  await connectDB();

  const query = userIdOpsional
    ? { platform: "instagram", akun_eksternal_id: String(userIdOpsional) }
    : { platform: "instagram" };
  const secretDoc = await ChannelSecret.findOne(query).sort({ diperbarui_pada: -1 }).lean();

  if (secretDoc?.access_token) {
    return {
      token: secretDoc.access_token,
      userId: secretDoc.akun_eksternal_id,
      sumber: "database",
      expiresAt: secretDoc.expires_at || null,
    };
  }

  const envToken = (process.env.IG_ACCESS_TOKEN || "").trim();
  const envUserId = (process.env.IG_USER_ID || "").trim();
  if (envToken) {
    return {
      token: envToken,
      userId: envUserId || "me",
      sumber: "env",
      expiresAt: null,
    };
  }

  return null;
}

/**
 * What: tentukan base URL Graph API yang tepat berdasarkan prefix token (EAA -> graph.facebook.com, IGAA -> graph.instagram.com)
 * Why: mendukung kedua jenis token Meta tanpa gagal karena perbedaan host API
 */
function resolveGraphEndpoint(pathSegmen, token, userId = "") {
  const pakaiFbGraph =
    String(token || "").startsWith("EAA") ||
    (process.env.IG_API_BASE_URL || "").includes("graph.facebook.com");
  const bersih = pathSegmen.replace(/^\/+/, "");
  if (pakaiFbGraph) {
    const versi = (process.env.IG_API_VERSION || "v22.0").replace(/\//g, "");
    const segmen = bersih.startsWith("me/") && userId ? `${userId}/${bersih.slice(3)}` : bersih === "me" && userId ? userId : bersih;
    return `https://graph.facebook.com/${versi}/${segmen}`;
  }
  return `https://graph.instagram.com/${bersih}`;
}

/**
 * What: tukar OAuth authorization code menjadi short-lived lalu long-lived token (60 hari)
 * Why: mengikuti alur resmi Instagram API with Instagram Login (api.instagram.com + graph.instagram.com)
 */
export async function tukarKodeOAuthInstagram(code, redirectUri) {
  const { appId, appSecret, lengkap } = ambilKredensialAppIg();
  if (!lengkap) {
    throw new Error("IG_APP_ID dan IG_APP_SECRET belum diset pada environment server");
  }

  const formBody = new URLSearchParams({
    client_id: appId,
    client_secret: appSecret,
    grant_type: "authorization_code",
    redirect_uri: redirectUri,
    code: code.replace(/#_$/, "").trim(),
  });

  const respPendek = await fetch("https://api.instagram.com/oauth/access_token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: formBody.toString(),
  });
  const dataPendek = await respPendek.json().catch(() => ({}));
  const entriPendek = Array.isArray(dataPendek?.data) ? dataPendek.data[0] : dataPendek;

  if (!respPendek.ok || !entriPendek?.access_token) {
    const pesan = dataPendek?.error_message || dataPendek?.error?.message || `HTTP ${respPendek.status}`;
    throw new Error(`Gagal menukar kode OAuth IG: ${pesan}`);
  }

  const tokenPendek = entriPendek.access_token;
  const userIdAwal = String(entriPendek.user_id || "");

  const tukarParams = new URLSearchParams({
    grant_type: "ig_exchange_token",
    client_secret: appSecret,
    access_token: tokenPendek,
  });

  const respPanjang = await fetch(
    `https://graph.instagram.com/access_token?${tukarParams.toString()}`
  );
  const dataPanjang = await respPanjang.json().catch(() => ({}));

  const tokenFinal = dataPanjang?.access_token || tokenPendek;
  const expiresInSec = Number(dataPanjang?.expires_in || 3600);
  const expiresAt = new Date(Date.now() + expiresInSec * 1000);

  return {
    accessToken: tokenFinal,
    userIdAwal,
    expiresAt,
    scopes: String(entriPendek.permissions || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  };
}

/**
 * What: ambil profil akun profesional Instagram dan simpan ke ChannelAkun serta ChannelSecret
 * Why: melengkapi data akun terhubung (username, followers, media_count) setelah otorisasi OAuth berhasil
 */
export async function simpanKoneksiInstagram(accessToken, userIdCadangan, expiresAt, scopes = []) {
  await connectDB();

  const apakahFbGraph = String(accessToken || "").startsWith("EAA");
  const fieldsProfil = apakahFbGraph
    ? "id,username,name,followers_count,follows_count,media_count"
    : "id,user_id,username,name,account_type,followers_count,follows_count,media_count";
  const urlProfil = resolveGraphEndpoint("me", accessToken, userIdCadangan);
  const profilResp = await fetch(
    `${urlProfil}?fields=${fieldsProfil}&access_token=${encodeURIComponent(accessToken)}`
  );
  const profil = await profilResp.json().catch(() => ({}));
  if (!profilResp.ok || (!profil.id && !profil.user_id)) {
    const pesan = profil?.error?.message || `HTTP ${profilResp.status}`;
    throw new Error(`Gagal membaca profil IG setelah OAuth: ${pesan}`);
  }

  const eksternalId = String(profil.user_id || profil.id || userIdCadangan);
  const sekarang = new Date();

  await ChannelSecret.findOneAndUpdate(
    { platform: "instagram", akun_eksternal_id: eksternalId },
    {
      $set: {
        access_token: accessToken,
        token_tipe: "bearer",
        expires_at: expiresAt,
        scopes,
        diperbarui_pada: sekarang,
      },
      $setOnInsert: { dibuat_pada: sekarang },
    },
    { upsert: true }
  );

  const akunAda = await ChannelAkun.findOne({
    platform: "instagram",
    akun_eksternal_id: eksternalId,
  }).lean();

  const akunSetOnInsert = { akun_aktif: true, dibuat_pada: sekarang };
  if (!akunAda) {
    akunSetOnInsert.akun_id = await nextSequence("channel_akuns");
  }

  const akunDoc = await ChannelAkun.findOneAndUpdate(
    { platform: "instagram", akun_eksternal_id: eksternalId },
    {
      $set: {
        akun_username: String(profil.username || ""),
        akun_nama: String(profil.name || profil.username || ""),
        followers: Number(profil.followers_count || 0),
        following: Number(profil.follows_count || 0),
        media_count: Number(profil.media_count || 0),
        raw_metrics: {
          account_type: profil.account_type || null,
          app_scoped_id: profil.id ? String(profil.id) : null,
        },
        akun_terakhir_sync: sekarang,
        diperbarui_pada: sekarang,
      },
      $setOnInsert: akunSetOnInsert,
    },
    { upsert: true, new: true }
  ).lean();

  const tanggalStr = sekarang.toISOString().slice(0, 10);
  await AkunSnapshot.updateOne(
    {
      platform: "instagram",
      akun_eksternal_id: eksternalId,
      snapshot_tanggal: tanggalStr,
    },
    {
      $set: {
        followers: Number(profil.followers_count || 0),
        following: Number(profil.follows_count || 0),
        media_count: Number(profil.media_count || 0),
        diperbarui_pada: sekarang,
      },
      $setOnInsert: { dibuat_pada: sekarang },
    },
    { upsert: true }
  );

  return akunDoc;
}

/**
 * What: ambil insights satu postingan IG dari Graph API dengan fallback metrik aman
 * Why: format VIDEO/REELS dan IMAGE/CAROUSEL_ALBUM mendukung daftar metrik berbeda
 */
async function ambilInsightsMediaIg(mediaId, mediaType, token) {
  const daftarKandidat =
    String(mediaType || "").toUpperCase() === "VIDEO"
      ? [
          "views,reach,likes,comments,shares,saved,total_interactions,ig_reels_video_view_total_time,ig_reels_avg_watch_time",
          "views,reach,likes,comments,saved,shares",
        ]
      : ["reach,likes,comments,shares,saved,total_interactions", "views,reach,likes,comments,saved,shares"];

  for (const metrik of daftarKandidat) {
    const urlIns = resolveGraphEndpoint(`${mediaId}/insights`, token);
    const resp = await fetch(
      `${urlIns}?metric=${encodeURIComponent(metrik)}&access_token=${encodeURIComponent(token)}`
    );
    if (!resp.ok) continue;
    const json = await resp.json().catch(() => ({}));
    const hasil = {};
    for (const entri of json?.data || []) {
      const val = entri?.values?.[0]?.value;
      if (entri?.name && val !== undefined) hasil[entri.name] = val;
    }
    return hasil;
  }
  return {};
}

/**
 * What: sinkronisasi ringkas profil, media terbaru (hingga 20 item), dan komentar IG dari Vercel
 * Why: memungkinkan admin menarik data IG terbaru langsung lewat tombol di dashboard web
 */
export async function sinkronInstagramRingkas(limit = 20) {
  const akses = await ambilAksesInstagram();
  if (!akses) {
    throw new Error("Akun Instagram belum terhubung. Klik 'Hubungkan Instagram' terlebih dulu.");
  }

  const { token, userId, expiresAt } = akses;
  const akun = await simpanKoneksiInstagram(token, userId, expiresAt);
  const eksternalAkunId = akun.akun_eksternal_id;

  const mediaParams = new URLSearchParams({
    fields:
      "id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count",
    limit: String(Math.min(Math.max(limit, 1), 25)),
    access_token: token,
  });
  const mediaUrl = resolveGraphEndpoint("me/media", token, eksternalAkunId);
  const mediaResp = await fetch(
    `${mediaUrl}?${mediaParams.toString()}`
  );
  const mediaJson = await mediaResp.json().catch(() => ({}));
  if (!mediaResp.ok) {
    const pesan = mediaJson?.error?.message || `HTTP ${mediaResp.status}`;
    throw new Error(`Gagal menarik media IG: ${pesan}`);
  }

  const sekarang = new Date();
  let kontenTersinkron = 0;
  let komentarTersinkron = 0;

  for (const item of mediaJson?.data || []) {
    if (!item?.id) continue;
    const insights = await ambilInsightsMediaIg(item.id, item.media_type, token);

    const views = Number(insights.views || insights.plays || 0);
    const reach = Number(insights.reach || 0);
    const likes = Number(insights.likes || item.like_count || 0);
    const commentsCount = Number(insights.comments || item.comments_count || 0);
    const shares = Number(insights.shares || 0);
    const saves = Number(insights.saved || 0);
    const totalInt = Number(
      insights.total_interactions || likes + commentsCount + shares + saves
    );
    const avgWatchMs = Number(insights.ig_reels_avg_watch_time || 0);
    const watchSec = avgWatchMs > 0 ? Number((avgWatchMs / 1000).toFixed(2)) : 0;
    const er = hitungEr(reach, views, totalInt, likes, commentsCount, shares, saves);

    const mediaType = String(item.media_type || "").toUpperCase();
    const productType = String(item.media_product_type || "").toUpperCase();
    let format = "image";
    if (productType === "REELS" || mediaType === "VIDEO") {
      format = productType === "FEED" ? "video" : "reel";
    } else if (mediaType === "CAROUSEL_ALBUM") {
      format = "carousel";
    }

    const kodeRisalah = deteksiRisalahKode(item.caption);
    const postAda = await KontenPost.findOne({
      platform: "instagram",
      konten_eksternal_id: String(item.id),
    }).lean();

    const setInsertPost = { dibuat_pada: sekarang, sumber_produksi: "manual" };
    if (!postAda) setInsertPost.konten_id = await nextSequence("konten_posts");

    const updateSetPost = {
      akun_eksternal_id: eksternalAkunId,
      konten_format: format,
      konten_judul_caption: String(item.caption || ""),
      konten_permalink: String(item.permalink || ""),
      konten_terbit_pada: item.timestamp ? new Date(item.timestamp) : sekarang,
      views,
      reach,
      likes,
      comments_count: commentsCount,
      shares,
      saves,
      total_interactions: totalInt,
      watch_time_avg_sec: watchSec,
      engagement_rate: er,
      platform_metrics: {
        media_type: item.media_type || null,
        media_product_type: item.media_product_type || null,
      },
      terakhir_sync_pada: sekarang,
      diperbarui_pada: sekarang,
    };
    if (kodeRisalah && !postAda?.risalah_kode) {
      updateSetPost.risalah_kode = kodeRisalah;
    }

    await KontenPost.updateOne(
      { platform: "instagram", konten_eksternal_id: String(item.id) },
      { $set: updateSetPost, $setOnInsert: setInsertPost },
      { upsert: true }
    );

    await KontenSnapshot.updateOne(
      {
        platform: "instagram",
        konten_eksternal_id: String(item.id),
        snapshot_diambil_pada: sekarang,
      },
      {
        $set: {
          snapshot_jendela: "web_sync",
          views,
          reach,
          likes,
          comments_count: commentsCount,
          shares,
          saves,
          total_interactions: totalInt,
          watch_time_avg_sec: watchSec,
          engagement_rate: er,
          diperbarui_pada: sekarang,
        },
        $setOnInsert: { dibuat_pada: sekarang },
      },
      { upsert: true }
    );

    kontenTersinkron += 1;

    if (commentsCount > 0) {
      const komParams = new URLSearchParams({
        fields: "id,text,username,timestamp,like_count,from,replies{id,text,username,timestamp,like_count,from}",
        limit: "50",
        access_token: token,
      });
      const komUrl = resolveGraphEndpoint(`${item.id}/comments`, token);
      const komResp = await fetch(
        `${komUrl}?${komParams.toString()}`
      );
      if (komResp.ok) {
        const komJson = await komResp.json().catch(() => ({}));
        for (const k of komJson?.data || []) {
          const simpanSatu = async (entri, parentId = null) => {
            if (!entri?.id) return;
            const kidStr = String(entri.id);
            const username = String(entri.username || entri?.from?.username || "");
            const pengId = entri?.from?.id ? String(entri.from.id) : null;
            const komAda = await Komentar.findOne({
              platform: "instagram",
              komentar_eksternal_id: kidStr,
            }).lean();

            const setInsertKom = {
              komentar_status: "baru",
              komentar_balasan_teks: null,
              komentar_dibalas_pada: null,
              dibuat_pada: sekarang,
            };
            if (!komAda) setInsertKom.komentar_id = await nextSequence("komentars");

            await Komentar.updateOne(
              { platform: "instagram", komentar_eksternal_id: kidStr },
              {
                $set: {
                  konten_eksternal_id: String(item.id),
                  parent_komentar_eksternal_id: parentId,
                  pengomentar_username: username,
                  pengomentar_eksternal_id: pengId,
                  komentar_teks: String(entri.text || ""),
                  komentar_likes_count: Number(entri.like_count || 0),
                  komentar_dibuat_pada: entri.timestamp ? new Date(entri.timestamp) : sekarang,
                  diperbarui_pada: sekarang,
                },
                $setOnInsert: setInsertKom,
              },
              { upsert: true }
            );
            komentarTersinkron += 1;

            const identitas = pengId || username;
            if (identitas) {
              const audKunci = `instagram:${identitas}`;
              const audAda = await Audiens.findOne({ audiens_kunci: audKunci }).lean();
              const setInsertAud = { dibuat_pada: sekarang };
              if (!audAda) {
                setInsertAud.audiens_id = await nextSequence("audiens");
                if (komAda) setInsertAud.total_komentar = 1;
              }
              const updAud = {
                $set: {
                  audiens_nama_tampil: username || identitas,
                  platform_utama: "instagram",
                  terakhir_interaksi_pada: entri.timestamp ? new Date(entri.timestamp) : sekarang,
                  diperbarui_pada: sekarang,
                },
                $setOnInsert: setInsertAud,
              };
              if (!komAda) updAud.$inc = { total_komentar: 1 };
              await Audiens.updateOne({ audiens_kunci: audKunci }, updAud, { upsert: true });
            }
          };

          await simpanSatu(k, null);
          for (const bal of k?.replies?.data || []) {
            await simpanSatu(bal, String(k.id));
          }
        }
      }
    }
  }

  return {
    akun_username: akun.akun_username,
    followers: akun.followers,
    konten_tersinkron: kontenTersinkron,
    komentar_tersinkron: komentarTersinkron,
  };
}

/**
 * What: kirim balasan teks ke satu komentar Instagram lewat Graph API
 * Why: memakai token tersimpan di ChannelSecret MongoDB atau env IG_ACCESS_TOKEN tanpa ekspos rahasia ke browser
 */
export async function balasKomentarInstagram(komentarEksternalId, pesan) {
  const akses = await ambilAksesInstagram();
  if (!akses?.token) {
    throw new Error("Instagram belum terhubung dan IG_ACCESS_TOKEN belum diset di server");
  }
  const endpoint = resolveGraphEndpoint(`${komentarEksternalId}/replies`, akses.token);

  const body = new URLSearchParams({
    message: pesan,
    access_token: akses.token,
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
