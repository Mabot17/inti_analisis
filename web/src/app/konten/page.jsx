"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/widgets/AppShell";
import { useGlobalLoading } from "@/widgets/LoadingProvider";
import { PlatformBadge, StatusBadge } from "@/widgets/StatusBadge";
import { panggilApi } from "@/widgets/useApi";
import {
  formatAngka,
  formatDetik,
  formatPersen,
  formatTanggalWib,
} from "@/core/app_formatter";

/**
 * What: halaman katalog konten lintas platform dengan filter format, kode risalah, pencarian, dan edit risalah cepat
 * Why: memudahkan penelusuran performa tiap postingan serta menautkannya ke korpus risalah 0000..0091
 */
export default function HalamanKonten() {
  const [platform, setPlatform] = useState("semua");
  const [format, setFormat] = useState("semua");
  const [risalah, setRisalah] = useState("");
  const [q, setQ] = useState("");
  const [urut, setUrut] = useState("views");
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0, page: 1, limit: 20 });
  const [memuat, setMemuat] = useState(true);
  const [editKunci, setEditKunci] = useState(null);
  const [inputRisalah, setInputRisalah] = useState("");
  const [inputSumber, setInputSumber] = useState("manual");
  const { denganLoading } = useGlobalLoading();

  const muatKonten = useCallback(async () => {
    await denganLoading("Memuat katalog konten...", async () => {
      setMemuat(true);
      const qs = new URLSearchParams({
        platform,
        format,
        risalah,
        q,
        urut,
        page: String(page),
        limit: "20",
      });
      const res = await panggilApi(`/api/konten?${qs.toString()}`);
      if (res.ok && res.data) {
        setData(res.data);
      }
      setMemuat(false);
    });
  }, [platform, format, risalah, q, urut, page, denganLoading]);

  useEffect(() => {
    muatKonten();
  }, [muatKonten]);

  async function simpanTautan(item) {
    await denganLoading("Menyimpan tautan risalah...", async () => {
      const res = await panggilApi("/api/konten", {
        method: "PATCH",
        body: JSON.stringify({
          platform: item.platform,
          konten_eksternal_id: item.konten_eksternal_id,
          risalah_kode: inputRisalah || null,
          sumber_produksi: inputSumber,
        }),
      });
      if (res.ok) {
        setEditKunci(null);
        await muatKonten();
      }
    });
  }

  const totalHalaman = Math.max(Math.ceil((data.total || 0) / (data.limit || 20)), 1);

  return (
    <AppShell judul="Katalog Konten" platform={platform} onChangePlatform={(v) => { setPlatform(v); setPage(1); }}>
      {/* Bar filter */}
      <div className="bg-white border border-garis rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <input
          type="text"
          value={q}
          onChange={(e) => { setQ(e.target.value); setPage(1); }}
          placeholder="Cari caption..."
          className="px-3 py-1.5 text-xs border border-garis rounded bg-white text-ink"
        />
        <input
          type="text"
          value={risalah}
          onChange={(e) => { setRisalah(e.target.value); setPage(1); }}
          placeholder="Kode risalah (mis. 0014)"
          className="px-3 py-1.5 text-xs border border-garis rounded bg-white text-ink"
        />
        <select
          value={format}
          onChange={(e) => { setFormat(e.target.value); setPage(1); }}
          className="px-3 py-1.5 text-xs border border-garis rounded bg-white text-ink"
        >
          <option value="semua">Semua Format</option>
          <option value="reel">Reel</option>
          <option value="short">Short</option>
          <option value="video">Video</option>
          <option value="image">Image</option>
          <option value="carousel">Carousel</option>
        </select>
        <select
          value={urut}
          onChange={(e) => { setUrut(e.target.value); setPage(1); }}
          className="px-3 py-1.5 text-xs border border-garis rounded bg-white text-ink"
        >
          <option value="views">Urut: Views Tertinggi</option>
          <option value="terbaru">Urut: Terbaru</option>
          <option value="saves">Urut: Saves Tertinggi</option>
          <option value="likes">Urut: Likes Tertinggi</option>
          <option value="komentar">Urut: Komentar Terbanyak</option>
          <option value="er">Urut: ER% Tertinggi</option>
        </select>
        <div className="flex items-center justify-end text-xs text-ink-soft angka">
          Total: {formatAngka(data.total)} konten
        </div>
      </div>

      {/* Tabel */}
      <div className="bg-white border border-garis rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="bg-kertas text-ink-soft border-b border-garis">
              <tr>
                <th className="py-2.5 px-4 font-medium">Kanal / Format</th>
                <th className="py-2.5 px-4 font-medium">Caption & Tautan</th>
                <th className="py-2.5 px-4 font-medium">Risalah / Sumber</th>
                <th className="py-2.5 px-4 font-medium text-right">Views</th>
                <th className="py-2.5 px-4 font-medium text-right">Reach</th>
                <th className="py-2.5 px-4 font-medium text-right">Likes</th>
                <th className="py-2.5 px-4 font-medium text-right">Komen</th>
                <th className="py-2.5 px-4 font-medium text-right">Saves</th>
                <th className="py-2.5 px-4 font-medium text-right">ER / Watch</th>
                <th className="py-2.5 px-4 font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-garis">
              {memuat ? (
                <tr>
                  <td colSpan={10} className="py-6 text-center text-ink-soft">
                    Memuat data konten...
                  </td>
                </tr>
              ) : data.items.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-6 text-center text-ink-soft">
                    Tidak ada konten yang cocok dengan filter saat ini.
                  </td>
                </tr>
              ) : (
                data.items.map((item) => {
                  const kunci = `${item.platform}:${item.konten_eksternal_id}`;
                  const sedangEdit = editKunci === kunci;
                  return (
                    <tr key={kunci} className="hover:bg-kertas/60 align-top">
                      <td className="py-2.5 px-4 whitespace-nowrap space-y-1">
                        <div>
                          <PlatformBadge platform={item.platform} />
                        </div>
                        <div>
                          <StatusBadge teks={item.konten_format} />
                        </div>
                      </td>
                      <td className="py-2.5 px-4 max-w-xs">
                        <div className="line-clamp-2 text-ink">
                          {item.konten_judul_caption || "(Tanpa caption)"}
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-[11px] text-ink-soft">
                          <span>{formatTanggalWib(item.konten_terbit_pada)}</span>
                          {item.konten_permalink ? (
                            <a
                              href={item.konten_permalink}
                              target="_blank"
                              rel="noreferrer"
                              className="text-primer hover:underline"
                            >
                              Buka post
                            </a>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        {sedangEdit ? (
                          <div className="space-y-1">
                            <input
                              type="text"
                              value={inputRisalah}
                              onChange={(e) => setInputRisalah(e.target.value)}
                              placeholder="0014"
                              className="w-20 px-2 py-1 text-xs border border-garis rounded"
                            />
                            <select
                              value={inputSumber}
                              onChange={(e) => setInputSumber(e.target.value)}
                              className="block w-24 px-1.5 py-1 text-xs border border-garis rounded bg-white"
                            >
                              <option value="manual">manual</option>
                              <option value="manim">manim</option>
                              <option value="remotion">remotion</option>
                            </select>
                          </div>
                        ) : (
                          <div className="space-y-1">
                            {item.risalah_kode ? (
                              <StatusBadge teks={`Risalah ${item.risalah_kode}`} nada="primer" />
                            ) : (
                              <span className="text-ink-soft">-</span>
                            )}
                            <div className="text-[11px] text-ink-soft">
                              {item.sumber_produksi || "manual"}
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right angka">{formatAngka(item.views)}</td>
                      <td className="py-2.5 px-4 text-right angka">{formatAngka(item.reach)}</td>
                      <td className="py-2.5 px-4 text-right angka">{formatAngka(item.likes)}</td>
                      <td className="py-2.5 px-4 text-right angka">
                        {formatAngka(item.comments_count)}
                      </td>
                      <td className="py-2.5 px-4 text-right angka">{formatAngka(item.saves)}</td>
                      <td className="py-2.5 px-4 text-right angka whitespace-nowrap">
                        <div>{formatPersen(item.engagement_rate)}</div>
                        <div className="text-[11px] text-ink-soft">
                          {formatDetik(item.watch_time_avg_sec)}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        {sedangEdit ? (
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => simpanTautan(item)}
                              className="px-2 py-1 rounded bg-primer text-white text-[11px]"
                            >
                              Simpan
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditKunci(null)}
                              className="px-2 py-1 rounded border border-garis text-[11px]"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditKunci(kunci);
                              setInputRisalah(item.risalah_kode || "");
                              setInputSumber(item.sumber_produksi || "manual");
                            }}
                            className="px-2 py-1 rounded border border-garis hover:bg-kertas text-[11px]"
                          >
                            Tautkan
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Paginasi */}
        <div className="p-3 border-t border-garis flex items-center justify-between text-xs text-ink-soft">
          <span>
            Halaman <strong className="angka">{page}</strong> dari{" "}
            <strong className="angka">{totalHalaman}</strong>
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(p - 1, 1))}
              className="px-2.5 py-1 border border-garis rounded bg-white disabled:opacity-50"
            >
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={page >= totalHalaman}
              onClick={() => setPage((p) => Math.min(p + 1, totalHalaman))}
              className="px-2.5 py-1 border border-garis rounded bg-white disabled:opacity-50"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
