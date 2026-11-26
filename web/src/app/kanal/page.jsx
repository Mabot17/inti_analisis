"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/widgets/AppShell";
import { PlatformBadge, StatusBadge } from "@/widgets/StatusBadge";
import { useGlobalLoading } from "@/widgets/LoadingProvider";
import { panggilApi } from "@/widgets/useApi";
import { formatAngka, formatTanggalWib } from "@/core/app_formatter";

/**
 * What: halaman pengelolaan koneksi OAuth kanal media sosial, redirect URI, dan tombol sinkronisasi langsung
 * Why: memungkinkan Bung menghubungkan akun IG Business tanpa menyalin token manual dan melihat masa berlaku token
 */
export default function HalamanKanal() {
  const [data, setData] = useState(null);
  const [banner, setBanner] = useState(null);
  const [hasilSync, setHasilSync] = useState(null);
  const { denganLoading, mulaiNavigasi } = useGlobalLoading();

  const muatKanal = useCallback(async () => {
    await denganLoading("Memeriksa koneksi kanal...", async () => {
      const res = await panggilApi("/api/kanal");
      if (res.ok && res.data) {
        setData(res.data);
      }
    });
  }, [denganLoading]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const qs = new URLSearchParams(window.location.search);
      const st = qs.get("ig_status");
      const ps = qs.get("ig_pesan");
      if (st) {
        setBanner({ status: st, pesan: ps || (st === "sukses" ? "Instagram terhubung." : "Gagal menghubungkan Instagram.") });
      }
    }
    muatKanal();
  }, [muatKanal]);

  async function jalankanSyncIg() {
    setHasilSync(null);
    await denganLoading("Menarik profil, media, dan komentar Instagram...", async () => {
      const res = await panggilApi("/api/ig/sync", { method: "POST" });
      if (!res.ok) {
        setBanner({ status: "gagal", pesan: res.message });
        return;
      }
      setHasilSync(res.data);
      setBanner({
        status: "sukses",
        pesan: `Sinkronisasi selesai: @${res.data.akun_username} (${res.data.konten_tersinkron} post, ${res.data.komentar_tersinkron} komentar)`,
      });
      await muatKanal();
    });
  }

  const kanalIg = (data?.kanal_terhubung || []).find((k) => k.platform === "instagram");

  return (
    <AppShell judul="Koneksi Kanal & OAuth">
      {banner ? (
        <div
          className={`p-3 text-xs rounded border ${
            banner.status === "sukses"
              ? "bg-sukses-muda border-sukses/20 text-sukses"
              : "bg-bahaya-muda border-bahaya/20 text-bahaya"
          }`}
        >
          {banner.pesan}
        </div>
      ) : null}

      {/* Panel Koneksi Instagram */}
      <section className="bg-white border border-garis rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-garis pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <PlatformBadge platform="instagram" />
              <StatusBadge
                teks={
                  kanalIg?.token_tersimpan
                    ? `Terhubung (@${kanalIg.akun_username || "aktif"})`
                    : "Belum Terhubung via OAuth"
                }
                nada={kanalIg?.token_tersimpan ? "sukses" : "waspada"}
              />
            </div>
            <p className="text-xs text-ink-soft">
              Otorisasi resmi Instagram Business Login (token otomatis berumur 60 hari di MongoDB).
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href="/api/ig/connect"
              onClick={() => mulaiNavigasi("Mengarahkan ke halaman login Instagram...")}
              className="px-4 py-2 rounded bg-primer hover:bg-primer-gelap text-white text-xs font-medium inline-block"
            >
              {kanalIg?.token_tersimpan ? "Perbarui Token Instagram" : "Hubungkan Instagram"}
            </a>
            <button
              type="button"
              onClick={jalankanSyncIg}
              className="px-4 py-2 rounded border border-garis bg-white hover:bg-kertas text-xs font-medium text-ink"
            >
              Tarik Data & Komentar IG
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="bg-kertas border border-garis rounded p-3 space-y-1.5">
            <div className="font-semibold text-ink">Valid OAuth Redirect URI (Callback URL)</div>
            <div className="angka text-[11px] bg-white border border-garis rounded px-2.5 py-1.5 break-all text-ink">
              {data?.ig_redirect_uri || "/auth/callback"}
            </div>
            <div className="text-[11px] text-ink-soft">
              Endpoint cadangan `/api/ig/callback` juga aktif. Tempel URL di atas ke Meta -&gt; Instagram -&gt; Business login settings.
            </div>
          </div>

          <div className="bg-kertas border border-garis rounded p-3 space-y-1.5">
            <div className="font-semibold text-ink">Status Konfigurasi Server</div>
            <div className="flex items-center gap-2">
              <span className="text-ink-soft">IG_APP_ID &amp; IG_APP_SECRET:</span>
              <StatusBadge
                teks={data?.ig_app_siap ? "Terpasang" : "Belum Diisi"}
                nada={data?.ig_app_siap ? "sukses" : "bahaya"}
              />
            </div>
            {kanalIg ? (
              <div className="text-[11px] text-ink-soft space-y-0.5 pt-1">
                <div>
                  Followers: <strong className="angka text-ink">{formatAngka(kanalIg.followers)}</strong> | Media:{" "}
                  <strong className="angka text-ink">{formatAngka(kanalIg.media_count)}</strong>
                </div>
                <div>
                  Berlaku hingga: <span className="text-ink">{formatTanggalWib(kanalIg.token_expires_at)}</span>
                </div>
              </div>
            ) : (
              <div className="text-[11px] text-ink-soft pt-1">
                Klik tombol Hubungkan Instagram setelah Redirect URI &amp; env App terpasang.
              </div>
            )}
          </div>
        </div>

        {hasilSync ? (
          <div className="bg-primer-muda border border-primer/20 rounded p-3 text-xs text-primer-gelap">
            Hasil sinkronisasi terakhir: @{hasilSync.akun_username} | Konten diperbarui:{" "}
            <strong className="angka">{hasilSync.konten_tersinkron}</strong> | Komentar ditarik:{" "}
            <strong className="angka">{hasilSync.komentar_tersinkron}</strong>
          </div>
        ) : null}
      </section>

      {/* Slot Ekspansi Multi-Platform */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { platform: "facebook", judul: "Facebook Page", catatan: "Siap disambungkan via Meta Graph API (pages_manage_posts & insights)." },
          { platform: "tiktok", judul: "TikTok Creator / Business", catatan: "Siap disambungkan via TikTok Login Kit & Research/Display API." },
          { platform: "youtube", judul: "YouTube Channel & Shorts", catatan: "Siap disambungkan via Google OAuth & YouTube Analytics API v3." },
        ].map((item) => (
          <div key={item.platform} className="bg-white border border-garis rounded-lg p-4 space-y-2">
            <div className="flex items-center justify-between">
              <PlatformBadge platform={item.platform} />
              <StatusBadge teks="Slot Siap (Fase 5)" />
            </div>
            <div className="text-sm font-semibold text-ink">{item.judul}</div>
            <p className="text-xs text-ink-soft">{item.catatan}</p>
          </div>
        ))}
      </section>
    </AppShell>
  );
}
