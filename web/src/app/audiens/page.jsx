"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/widgets/AppShell";
import { useGlobalLoading } from "@/widgets/LoadingProvider";
import { PlatformBadge } from "@/widgets/StatusBadge";
import { panggilApi } from "@/widgets/useApi";
import { formatAngka, formatTanggalWib } from "@/core/app_formatter";

/**
 * What: halaman CRM pembaca aktif yang mencatat riwayat interaksi pengomentar lintas platform
 * Why: mengenali audiens setia dan merawat catatan dialog tanpa mengandalkan ingatan manual
 */
export default function HalamanAudiens() {
  const [platform, setPlatform] = useState("semua");
  const [items, setItems] = useState([]);
  const [memuat, setMemuat] = useState(true);
  const [editKunci, setEditKunci] = useState(null);
  const [catatan, setCatatan] = useState("");
  const { denganLoading } = useGlobalLoading();

  const muatAudiens = useCallback(async () => {
    await denganLoading("Memuat data pembaca...", async () => {
      setMemuat(true);
      const res = await panggilApi(`/api/audiens?platform=${encodeURIComponent(platform)}`);
      if (res.ok && res.data) {
        setItems(res.data.items || []);
      }
      setMemuat(false);
    });
  }, [platform, denganLoading]);

  useEffect(() => {
    muatAudiens();
  }, [muatAudiens]);

  async function simpanCatatan(kunci) {
    await denganLoading("Menyimpan catatan pembaca...", async () => {
      const res = await panggilApi("/api/audiens", {
        method: "PATCH",
        body: JSON.stringify({ audiens_kunci: kunci, catatan }),
      });
      if (res.ok) {
        setEditKunci(null);
        await muatAudiens();
      }
    });
  }

  return (
    <AppShell judul="CRM Pembaca Aktif" platform={platform} onChangePlatform={setPlatform}>
      <div className="bg-white border border-garis rounded-lg overflow-hidden">
        <div className="p-4 border-b border-garis flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink">Daftar Pembaca Berinteraksi</h2>
          <span className="text-xs text-ink-soft angka">{formatAngka(items.length)} profil</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead className="bg-kertas text-ink-soft border-b border-garis">
              <tr>
                <th className="py-2.5 px-4 font-medium">Pembaca</th>
                <th className="py-2.5 px-4 font-medium">Platform Utama</th>
                <th className="py-2.5 px-4 font-medium text-right">Total Komentar</th>
                <th className="py-2.5 px-4 font-medium">Terakhir Hadir (WIB)</th>
                <th className="py-2.5 px-4 font-medium">Catatan Hubungan</th>
                <th className="py-2.5 px-4 font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-garis">
              {memuat ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-ink-soft">
                    Memuat data pembaca...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-ink-soft">
                    Belum ada profil pembaca tercatat.
                  </td>
                </tr>
              ) : (
                items.map((a) => {
                  const sedangEdit = editKunci === a.audiens_kunci;
                  return (
                    <tr key={a.audiens_kunci} className="hover:bg-kertas/60">
                      <td className="py-2.5 px-4 font-medium text-ink">
                        @{a.audiens_nama_tampil}
                      </td>
                      <td className="py-2.5 px-4">
                        <PlatformBadge platform={a.platform_utama} />
                      </td>
                      <td className="py-2.5 px-4 text-right angka">
                        {formatAngka(a.total_komentar)}
                      </td>
                      <td className="py-2.5 px-4 text-ink-soft whitespace-nowrap">
                        {formatTanggalWib(a.terakhir_interaksi_pada)}
                      </td>
                      <td className="py-2.5 px-4 max-w-xs">
                        {sedangEdit ? (
                          <input
                            type="text"
                            value={catatan}
                            onChange={(e) => setCatatan(e.target.value)}
                            className="w-full px-2 py-1 border border-garis rounded text-xs"
                          />
                        ) : (
                          <span className="text-ink-soft">{a.catatan || "-"}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        {sedangEdit ? (
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => simpanCatatan(a.audiens_kunci)}
                              className="px-2 py-1 bg-primer text-white rounded text-[11px]"
                            >
                              Simpan
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditKunci(null)}
                              className="px-2 py-1 border border-garis rounded text-[11px]"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditKunci(a.audiens_kunci);
                              setCatatan(a.catatan || "");
                            }}
                            className="px-2 py-1 border border-garis rounded text-[11px] hover:bg-kertas"
                          >
                            Ubah Catatan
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
      </div>
    </AppShell>
  );
}
