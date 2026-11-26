"use client";

/**
 * What: kartu ringkasan KPI datar dengan angka monospaced dan label status bersih
 * Why: komponen bersama untuk menampilkan metrik dashboard tanpa duplikasi markup kartu
 */
export function StatCard({ judul, nilai, keterangan = "", aksen = "netral" }) {
  const petaGaris = {
    netral: "border-garis",
    primer: "border-l-4 border-l-primer border-garis",
    sukses: "border-l-4 border-l-sukses border-garis",
    waspada: "border-l-4 border-l-waspada border-garis",
  };
  return (
    <div className={`bg-white border rounded-lg p-4 ${petaGaris[aksen] || petaGaris.netral}`}>
      <div className="text-xs font-medium text-ink-soft uppercase tracking-wide">{judul}</div>
      <div className="mt-1.5 text-2xl font-semibold text-ink angka">{nilai}</div>
      {keterangan ? <div className="mt-1 text-xs text-ink-soft">{keterangan}</div> : null}
    </div>
  );
}
