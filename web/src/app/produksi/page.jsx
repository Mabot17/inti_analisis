"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/widgets/AppShell";
import { useGlobalLoading } from "@/widgets/LoadingProvider";
import { PlatformBadge, StatusBadge } from "@/widgets/StatusBadge";
import { panggilApi } from "@/widgets/useApi";
import { TAHAP_ANTREAN } from "@/core/constants";

/**
 * What: halaman papan Kanban produksi konten lintas platform yang terhubung ke antrean Manim lokal
 * Why: mengelola alur ide dari komentar atau risalah hingga siap render dan evaluasi pasca-terbit
 */
export default function HalamanProduksi() {
  const [items, setItems] = useState([]);
  const [memuat, setMemuat] = useState(true);
  const [judul, setJudul] = useState("");
  const [risalahKode, setRisalahKode] = useState("");
  const [hook, setHook] = useState("");
  const [rasio, setRasio] = useState("9:16");
  const [scene, setScene] = useState("kutipan_resonansi");
  const [target, setTarget] = useState(["instagram", "tiktok", "youtube"]);
  const { denganLoading } = useGlobalLoading();

  const muatAntrean = useCallback(async () => {
    await denganLoading("Memuat papan antrean Manim...", async () => {
      setMemuat(true);
      const res = await panggilApi("/api/produksi");
      if (res.ok && res.data) {
        setItems(res.data.items || []);
      }
      setMemuat(false);
    });
  }, [denganLoading]);

  useEffect(() => {
    muatAntrean();
  }, [muatAntrean]);

  function toggleTarget(plat) {
    setTarget((prev) =>
      prev.includes(plat) ? prev.filter((x) => x !== plat) : [...prev, plat]
    );
  }

  async function buatKartu(e) {
    e.preventDefault();
    await denganLoading("Menambah kartu ke antrean Manim...", async () => {
      const res = await panggilApi("/api/produksi", {
        method: "POST",
        body: JSON.stringify({
          antrean_judul: judul,
          risalah_kode: risalahKode || null,
          skrip_hook: hook,
          rasio,
          manim_scene: scene,
          target_platforms: target.length > 0 ? target : ["instagram"],
        }),
      });
      if (res.ok) {
        setJudul("");
        setRisalahKode("");
        setHook("");
        await muatAntrean();
      }
    });
  }

  async function pindahTahap(kode, statusBaru) {
    await denganLoading("Memindahkan tahap Kanban...", async () => {
      const res = await panggilApi("/api/produksi", {
        method: "PATCH",
        body: JSON.stringify({ antrean_kode: kode, antrean_status: statusBaru }),
      });
      if (res.ok) {
        await muatAntrean();
      }
    });
  }

  return (
    <AppShell judul="Antrean Produksi Manim & Multi-Kanal">
      {/* Form buat kartu baru */}
      <form
        onSubmit={buatKartu}
        className="bg-white border border-garis rounded-lg p-4 space-y-3"
      >
        <div className="text-sm font-semibold text-ink">Tambah Gagasan / Tugas Render Manim</div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <input
            type="text"
            required
            value={judul}
            onChange={(e) => setJudul(e.target.value)}
            placeholder="Judul konten / topik"
            className="md:col-span-2 px-3 py-1.5 text-xs border border-garis rounded"
          />
          <input
            type="text"
            value={risalahKode}
            onChange={(e) => setRisalahKode(e.target.value)}
            placeholder="Kode risalah (mis. 0060)"
            className="px-3 py-1.5 text-xs border border-garis rounded"
          />
          <select
            value={rasio}
            onChange={(e) => setRasio(e.target.value)}
            className="px-3 py-1.5 text-xs border border-garis rounded bg-white"
          >
            <option value="9:16">Rasio 9:16 (Reels/TikTok/Shorts)</option>
            <option value="16:9">Rasio 16:9 (YouTube Reguler)</option>
            <option value="1:1">Rasio 1:1 (Feed)</option>
          </select>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
          <input
            type="text"
            value={hook}
            onChange={(e) => setHook(e.target.value)}
            placeholder="Hook pembuka (1 kalimat kuat)"
            className="md:col-span-2 px-3 py-1.5 text-xs border border-garis rounded"
          />
          <select
            value={scene}
            onChange={(e) => setScene(e.target.value)}
            className="px-3 py-1.5 text-xs border border-garis rounded bg-white"
          >
            <option value="kutipan_resonansi">Scene: kutipan_resonansi</option>
            <option value="diagram_onemath">Scene: diagram_onemath</option>
            <option value="balasan_komentar">Scene: balasan_komentar</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="text-ink-soft">Target platform:</span>
            {["instagram", "facebook", "tiktok", "youtube"].map((p) => (
              <label key={p} className="inline-flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={target.includes(p)}
                  onChange={() => toggleTarget(p)}
                />
                <span>{p}</span>
              </label>
            ))}
          </div>
          <button
            type="submit"
            className="px-4 py-1.5 rounded bg-primer hover:bg-primer-gelap text-white text-xs font-medium"
          >
            Tambah ke Antrean
          </button>
        </div>
      </form>

      {/* Papan Kanban */}
      {memuat ? (
        <div className="text-xs text-ink-soft">Memuat papan antrean produksi...</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {TAHAP_ANTREAN.map((tahap) => {
            const kartuTahap = items.filter((i) => i.antrean_status === tahap.id);
            return (
              <div
                key={tahap.id}
                className="bg-white border border-garis rounded-lg flex flex-col"
              >
                <div className="p-3 border-b border-garis flex items-center justify-between bg-kertas rounded-t-lg">
                  <span className="text-xs font-semibold text-ink">{tahap.label}</span>
                  <span className="text-xs angka text-ink-soft">{kartuTahap.length}</span>
                </div>
                <div className="p-3 space-y-2.5 flex-1">
                  {kartuTahap.length === 0 ? (
                    <div className="text-[11px] text-ink-soft py-4 text-center">Kosong</div>
                  ) : (
                    kartuTahap.map((k) => (
                      <div
                        key={k.antrean_kode}
                        className="border border-garis rounded p-3 space-y-2 bg-white"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] angka font-semibold text-primer">
                            {k.antrean_kode}
                          </span>
                          <StatusBadge teks={k.rasio || "9:16"} />
                        </div>
                        <div className="text-xs font-semibold text-ink">{k.antrean_judul}</div>
                        {k.skrip_hook ? (
                          <div className="text-[11px] text-ink-soft">{k.skrip_hook}</div>
                        ) : null}
                        <div className="flex flex-wrap gap-1">
                          {(k.target_platforms || []).map((plat) => (
                            <PlatformBadge key={plat} platform={plat} />
                          ))}
                          {k.risalah_kode ? (
                            <StatusBadge teks={`Risalah ${k.risalah_kode}`} nada="primer" />
                          ) : null}
                        </div>
                        <div className="pt-1 border-t border-garis flex items-center justify-between gap-2">
                          <span className="text-[11px] text-ink-soft">{k.manim_scene}</span>
                          <select
                            value={k.antrean_status}
                            onChange={(e) => pindahTahap(k.antrean_kode, e.target.value)}
                            className="text-[11px] border border-garis rounded px-1.5 py-0.5 bg-white"
                          >
                            {TAHAP_ANTREAN.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
