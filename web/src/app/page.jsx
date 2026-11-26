"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { AppShell } from "@/widgets/AppShell";
import { useGlobalLoading } from "@/widgets/LoadingProvider";
import { StatCard } from "@/widgets/StatCard";
import { PlatformBadge, StatusBadge } from "@/widgets/StatusBadge";
import { panggilApi } from "@/widgets/useApi";
import {
  formatAngka,
  formatDetik,
  formatPersen,
  formatRingkas,
  formatTanggalWib,
} from "@/core/app_formatter";

/**
 * What: halaman dashboard KPI utama yang menampilkan agregasi performa lintas platform dan grafik tren
 * Why: memberi gambaran cepat efektivitas konten, kualitas interaksi (saves/shares/watch time), dan antrean kerja
 */
export default function HalamanDashboard() {
  const [platform, setPlatform] = useState("semua");
  const [data, setData] = useState(null);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState("");
  const { mulaiLoading } = useGlobalLoading();

  useEffect(() => {
    let aktif = true;
    const tutup = mulaiLoading("Memuat ringkasan analitik INTISATU...");
    async function muat() {
      setMemuat(true);
      try {
        const res = await panggilApi(`/api/dashboard?platform=${encodeURIComponent(platform)}`);
        if (!aktif) return;
        if (!res.ok) {
          setGalat(res.message);
        } else {
          setGalat("");
          setData(res.data);
        }
        setMemuat(false);
      } finally {
        tutup();
      }
    }
    muat();
    return () => {
      aktif = false;
      tutup();
    };
  }, [platform, mulaiLoading]);

  const r = data?.ringkasan || {};
  const grafikData = (data?.tren_terbaru || []).map((item, idx) => ({
    label: item.konten_judul_caption
      ? item.konten_judul_caption.slice(0, 14)
      : `#${idx + 1}`,
    views: item.views || 0,
    reach: item.reach || 0,
    saves: item.saves || 0,
  }));

  return (
    <AppShell judul="Dashboard Analitik" platform={platform} onChangePlatform={setPlatform}>
      {galat ? (
        <div className="p-3 text-sm rounded border border-bahaya/20 bg-bahaya-muda text-bahaya">
          {galat}
        </div>
      ) : null}

      {memuat && !data ? (
        <div className="py-12 text-center text-xs text-ink-soft">
          Menyiapkan data ringkasan...
        </div>
      ) : null}

      {data ? (
        <>
          {/* Kartu KPI utama */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              judul="Total Konten"
              nilai={formatAngka(r.total_konten)}
              keterangan={`Rata-rata ER ${formatPersen(r.rata_er)}`}
              aksen="primer"
            />
            <StatCard
              judul="Total Views & Reach"
              nilai={formatAngka(r.total_views)}
              keterangan={`Reach ${formatAngka(r.total_reach)} | Avg watch ${formatDetik(r.rata_watch_sec)}`}
            />
            <StatCard
              judul="Interaksi Bernilai Tinggi"
              nilai={formatAngka((r.total_saves || 0) + (r.total_shares || 0))}
              keterangan={`Saves ${formatAngka(r.total_saves)} | Shares ${formatAngka(r.total_shares)} | Likes ${formatAngka(r.total_likes)}`}
              aksen="sukses"
            />
            <StatCard
              judul="Inbox & Produksi"
              nilai={`${formatAngka(r.komentar_baru)} Komentar`}
              keterangan={`${formatAngka(r.total_audiens)} pembaca | ${formatAngka(r.antrean_aktif)} antrean Manim`}
              aksen="waspada"
            />
          </section>

          {/* Grafik tren views & reach + ringkasan per platform/format */}
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 bg-white border border-garis rounded-lg p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-ink">
                  Views vs Reach (12 Konten Terakhir)
                </h2>
                <span className="text-xs text-ink-soft">Urut kronologis terbit</span>
              </div>
              {grafikData.length === 0 ? (
                <div className="h-60 flex items-center justify-center text-xs text-ink-soft">
                  Belum ada data konten untuk ditampilkan.
                </div>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={grafikData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#334155" }} />
                      <YAxis
                        tickFormatter={formatRingkas}
                        tick={{ fontSize: 11, fill: "#334155" }}
                      />
                      <Tooltip />
                      <Bar dataKey="views" name="Views" fill="#1D4ED8" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="reach" name="Reach" fill="#15803D" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="bg-white border border-garis rounded-lg p-4 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-ink mb-2">Komposisi per Platform</h2>
                {(data.per_platform || []).length === 0 ? (
                  <p className="text-xs text-ink-soft">Belum ada data kanal.</p>
                ) : (
                  <div className="space-y-2">
                    {data.per_platform.map((p) => (
                      <div
                        key={p._id}
                        className="flex items-center justify-between text-xs border-b border-garis pb-1.5"
                      >
                        <PlatformBadge platform={p._id} />
                        <span className="angka text-ink">
                          {formatAngka(p.total_konten)} post | {formatAngka(p.total_views)} views
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h2 className="text-sm font-semibold text-ink mb-2">Komposisi per Format</h2>
                {(data.per_format || []).length === 0 ? (
                  <p className="text-xs text-ink-soft">Belum ada format tercatat.</p>
                ) : (
                  <div className="space-y-2">
                    {data.per_format.map((f) => (
                      <div
                        key={f._id || "lainnya"}
                        className="flex items-center justify-between text-xs border-b border-garis pb-1.5"
                      >
                        <StatusBadge teks={(f._id || "lainnya").toUpperCase()} />
                        <span className="angka text-ink">
                          {formatAngka(f.jumlah)} konten | {formatAngka(f.total_saves)} saves
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Tabel top konten */}
          <section className="bg-white border border-garis rounded-lg">
            <div className="p-4 border-b border-garis flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">Konten dengan Performa Tertinggi</h2>
              <Link href="/konten" className="text-xs font-medium text-primer hover:underline">
                Lihat seluruh katalog
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="bg-kertas text-ink-soft border-b border-garis">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Kanal & Format</th>
                    <th className="py-2.5 px-4 font-medium">Cuplikan Caption / Risalah</th>
                    <th className="py-2.5 px-4 font-medium text-right">Views</th>
                    <th className="py-2.5 px-4 font-medium text-right">Likes</th>
                    <th className="py-2.5 px-4 font-medium text-right">Komentar</th>
                    <th className="py-2.5 px-4 font-medium text-right">Saves</th>
                    <th className="py-2.5 px-4 font-medium text-right">Watch</th>
                    <th className="py-2.5 px-4 font-medium">Terbit (WIB)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-garis">
                  {(data.top_konten || []).length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-ink-soft">
                        Belum ada data konten tersimpan.
                      </td>
                    </tr>
                  ) : (
                    data.top_konten.map((item) => (
                      <tr key={`${item.platform}-${item.konten_eksternal_id}`} className="hover:bg-kertas/60">
                        <td className="py-2.5 px-4 whitespace-nowrap space-x-1">
                          <PlatformBadge platform={item.platform} />
                          <StatusBadge teks={item.konten_format} />
                        </td>
                        <td className="py-2.5 px-4 max-w-xs">
                          <div className="truncate text-ink font-medium">
                            {item.konten_judul_caption || "(Tanpa caption)"}
                          </div>
                          {item.risalah_kode ? (
                            <span className="text-[11px] text-primer">
                              Risalah {item.risalah_kode}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2.5 px-4 text-right angka">{formatAngka(item.views)}</td>
                        <td className="py-2.5 px-4 text-right angka">{formatAngka(item.likes)}</td>
                        <td className="py-2.5 px-4 text-right angka">
                          {formatAngka(item.comments_count)}
                        </td>
                        <td className="py-2.5 px-4 text-right angka">{formatAngka(item.saves)}</td>
                        <td className="py-2.5 px-4 text-right angka">
                          {formatDetik(item.watch_time_avg_sec)}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap text-ink-soft">
                          {formatTanggalWib(item.konten_terbit_pada)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </AppShell>
  );
}
