"use client";

import { LogoInti } from "./LogoInti";

/**
 * What: overlay Global Loading penuh layar (fixed inset-0 z-50) dengan Logo Kit INTISATU
 * Why: menutup seluruh layar secara bersih saat perpindahan halaman, login, maupun pemuatan data API
 */
export function GlobalLoading({
  pesan = "Menyelaraskan data analitik INTISATU...",
  subpesan = "Mohon tunggu sejenak",
  layarPenuh = true,
}) {
  const kelasWadah = layarPenuh
    ? "fixed inset-0 z-50 bg-kertas/90 backdrop-blur-[2px]"
    : "min-h-[60vh] w-full bg-kertas";

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={`${kelasWadah} flex flex-col items-center justify-center p-6 text-center`}
    >
      <div className="bg-white border border-garis rounded-lg px-8 py-7 max-w-sm w-full flex flex-col items-center shadow-sm">
        <LogoInti ukuran="xl" berdenyut />
        <div className="mt-4 text-sm font-semibold text-ink">INTISATU</div>
        <div className="mt-1 text-xs text-ink-soft">{pesan}</div>
        <div className="mt-4 w-full h-1.5 bg-kertas rounded overflow-hidden border border-garis">
          <div className="h-full w-1/2 bg-primer animate-pulse rounded" />
        </div>
        {subpesan ? <div className="mt-2 text-[11px] text-ink-soft">{subpesan}</div> : null}
      </div>
    </div>
  );
}
