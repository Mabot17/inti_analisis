"use client";

import { LogoInti } from "./LogoInti";

/**
 * What: tampilan Global Loading netral dengan Logo Kit INTISATU yang berdenyut tenang
 * Why: menggantikan teks polos "Memuat..." saat transisi rute Next.js maupun pengambilan data awal API
 */
export function GlobalLoading({
  pesan = "Menyelaraskan data analitik INTISATU...",
  subpesan = "Mohon tunggu sejenak",
  layarPenuh = false,
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`${
        layarPenuh ? "min-h-screen" : "min-h-[60vh]"
      } w-full flex flex-col items-center justify-center bg-kertas p-6 text-center`}
    >
      <div className="bg-white border border-garis rounded-lg px-8 py-7 max-w-sm w-full flex flex-col items-center">
        <LogoInti ukuran="xl" berdenyut />
        <div className="mt-4 text-sm font-semibold text-ink">INTI Analisis</div>
        <div className="mt-1 text-xs text-ink-soft">{pesan}</div>
        <div className="mt-4 w-full h-1 bg-kertas rounded overflow-hidden border border-garis">
          <div className="h-full w-1/2 bg-primer animate-pulse rounded" />
        </div>
        {subpesan ? <div className="mt-2 text-[11px] text-ink-soft">{subpesan}</div> : null}
      </div>
    </div>
  );
}
