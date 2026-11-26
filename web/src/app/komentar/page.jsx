"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/widgets/AppShell";
import { useGlobalLoading } from "@/widgets/LoadingProvider";
import { PlatformBadge, StatusBadge } from "@/widgets/StatusBadge";
import { panggilApi } from "@/widgets/useApi";
import { STATUS_KOMENTAR } from "@/core/constants";
import { formatAngka, formatTanggalWib } from "@/core/app_formatter";

const PETA_NADA_STATUS = Object.fromEntries(STATUS_KOMENTAR.map((s) => [s.id, s]));

/**
 * What: halaman inbox komentar lintas platform dengan aksi balas dan angkat ke antrean produksi Manim
 * Why: memastikan pertanyaan atau komentar penting audiens tidak tenggelam di notifikasi media sosial
 */
export default function HalamanKomentar() {
  const [platform, setPlatform] = useState("semua");
  const [status, setStatus] = useState("semua");
  const [items, setItems] = useState([]);
  const [memuat, setMemuat] = useState(true);
  const [balasanDraft, setBalasanDraft] = useState({});
  const [pesanInfo, setPesanInfo] = useState("");
  const { denganLoading } = useGlobalLoading();

  const muatKomentar = useCallback(async () => {
    await denganLoading("Memuat inbox komentar...", async () => {
      setMemuat(true);
      const qs = new URLSearchParams({ platform, status });
      const res = await panggilApi(`/api/komentar?${qs.toString()}`);
      if (res.ok && res.data) {
        setItems(res.data.items || []);
      }
      setMemuat(false);
    });
  }, [platform, status, denganLoading]);

  useEffect(() => {
    muatKomentar();
  }, [muatKomentar]);

  async function prosesAksi(komentar, payloadTambahan) {
    await denganLoading("Memproses komentar...", async () => {
      setPesanInfo("");
      const res = await panggilApi("/api/komentar", {
        method: "PATCH",
        body: JSON.stringify({
          platform: komentar.platform,
          komentar_eksternal_id: komentar.komentar_eksternal_id,
          ...payloadTambahan,
        }),
      });
      if (!res.ok) {
        setPesanInfo(res.message);
        return;
      }
      if (res.data?.antrean_baru) {
        setPesanInfo(
          `Berhasil diangkat ke Antrean Manim: ${res.data.antrean_baru.antrean_kode}`
        );
      } else {
        setPesanInfo(res.message);
      }
      await muatKomentar();
    });
  }

  return (
    <AppShell judul="Inbox Komentar" platform={platform} onChangePlatform={setPlatform}>
      <div className="bg-white border border-garis rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setStatus("semua")}
            className={`px-3 py-1.5 text-xs rounded border ${
              status === "semua" ? "bg-primer-muda text-primer-gelap border-primer/20" : "border-garis"
            }`}
          >
            Semua
          </button>
          {STATUS_KOMENTAR.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStatus(s.id)}
              className={`px-3 py-1.5 text-xs rounded border ${
                status === s.id
                  ? "bg-primer-muda text-primer-gelap border-primer/20"
                  : "border-garis"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <span className="text-xs text-ink-soft angka">{formatAngka(items.length)} komentar tampil</span>
      </div>

      {pesanInfo ? (
        <div className="p-3 text-xs rounded border border-primer/20 bg-primer-muda text-primer-gelap">
          {pesanInfo}
        </div>
      ) : null}

      <div className="space-y-3">
        {memuat ? (
          <div className="bg-white border border-garis rounded-lg p-6 text-xs text-ink-soft">
            Memuat daftar komentar...
          </div>
        ) : items.length === 0 ? (
          <div className="bg-white border border-garis rounded-lg p-6 text-xs text-ink-soft">
            Belum ada komentar pada filter ini. Jalankan `inti sync --platform instagram` di engine lokal setelah token diisi.
          </div>
        ) : (
          items.map((k) => {
            const kunci = `${k.platform}:${k.komentar_eksternal_id}`;
            const infoStatus = PETA_NADA_STATUS[k.komentar_status] || {
              label: k.komentar_status,
              nada: "netral",
            };
            return (
              <div key={kunci} className="bg-white border border-garis rounded-lg p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <PlatformBadge platform={k.platform} />
                    <StatusBadge teks={infoStatus.label} nada={infoStatus.nada} />
                    <span className="text-xs font-semibold text-ink">
                      @{k.pengomentar_username || "anonim"}
                    </span>
                    {k.parent_komentar_eksternal_id ? (
                      <StatusBadge teks="Balasan" />
                    ) : null}
                  </div>
                  <div className="text-xs text-ink-soft">
                    Likes: <span className="angka">{formatAngka(k.komentar_likes_count)}</span> |{" "}
                    {formatTanggalWib(k.komentar_dibuat_pada)}
                  </div>
                </div>

                <p className="text-sm text-ink leading-relaxed">{k.komentar_teks}</p>

                {k.konten_induk ? (
                  <div className="text-xs text-ink-soft bg-kertas border border-garis rounded p-2.5">
                    Post asal:{" "}
                    <span className="text-ink">
                      {(k.konten_induk.konten_judul_caption || "").slice(0, 120)}
                    </span>
                  </div>
                ) : null}

                {k.komentar_balasan_teks ? (
                  <div className="text-xs bg-sukses-muda border border-sukses/20 rounded p-2.5 text-ink">
                    <strong>Balasan tercatat:</strong> {k.komentar_balasan_teks}
                  </div>
                ) : null}

                <div className="pt-2 border-t border-garis flex flex-col md:flex-row gap-2">
                  <input
                    type="text"
                    value={balasanDraft[kunci] || ""}
                    onChange={(e) =>
                      setBalasanDraft((prev) => ({ ...prev, [kunci]: e.target.value }))
                    }
                    placeholder="Tulis balasan untuk komentar ini..."
                    className="flex-1 px-3 py-1.5 text-xs border border-garis rounded bg-white"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        prosesAksi(k, {
                          balasan_teks: balasanDraft[kunci] || "",
                          kirim_ke_platform: false,
                        })
                      }
                      className="px-3 py-1.5 text-xs font-medium rounded border border-garis hover:bg-kertas"
                    >
                      Catat Balasan
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        prosesAksi(k, {
                          balasan_teks: balasanDraft[kunci] || "",
                          kirim_ke_platform: true,
                        })
                      }
                      className="px-3 py-1.5 text-xs font-medium rounded bg-primer text-white hover:bg-primer-gelap"
                    >
                      Balas ke IG
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        prosesAksi(k, {
                          angkat_ke_antrean: true,
                          target_platforms: ["instagram", "tiktok", "youtube"],
                        })
                      }
                      className="px-3 py-1.5 text-xs font-medium rounded border border-primer/30 text-primer-gelap bg-primer-muda"
                    >
                      Angkat ke Manim
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </AppShell>
  );
}
