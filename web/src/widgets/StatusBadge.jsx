"use client";

import { LABEL_PLATFORM } from "@/core/constants";

/**
 * What: lencana status datar memakai palet Tailwind pas-crm tanpa emoji
 * Why: menyeragamkan indikator status komentar, tahap Kanban, dan format konten
 */
export function StatusBadge({ teks, nada = "netral" }) {
  const gaya = {
    primer: "bg-primer-muda text-primer-gelap border-primer/20",
    sukses: "bg-sukses-muda text-sukses border-sukses/20",
    waspada: "bg-waspada-muda text-waspada border-waspada/20",
    bahaya: "bg-bahaya-muda text-bahaya border-bahaya/20",
    netral: "bg-kertas text-ink-soft border-garis",
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded border ${
        gaya[nada] || gaya.netral
      }`}
    >
      {teks}
    </span>
  );
}

/**
 * What: lencana nama platform kanal media sosial (Instagram, Facebook, TikTok, YouTube)
 * Why: memudahkan identifikasi asal platform di daftar konten, komentar, dan Kanban
 */
export function PlatformBadge({ platform }) {
  const petaNada = {
    instagram: "primer",
    facebook: "netral",
    tiktok: "waspada",
    youtube: "bahaya",
  };
  return <StatusBadge teks={LABEL_PLATFORM[platform] || platform} nada={petaNada[platform] || "netral"} />;
}
