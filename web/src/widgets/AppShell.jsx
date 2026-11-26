"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { DAFTAR_PLATFORM } from "@/core/constants";
import { LogoInti } from "./LogoInti";
import { useGlobalLoading } from "./LoadingProvider";
import { panggilApi } from "./useApi";

const MENU_NAVIGASI = [
  { href: "/", label: "Dashboard" },
  { href: "/konten", label: "Katalog Konten" },
  { href: "/vault", label: "Vault Video" },
  { href: "/komentar", label: "Inbox Komentar" },
  { href: "/audiens", label: "CRM Pembaca" },
  { href: "/produksi", label: "Antrean Manim" },
  { href: "/kanal", label: "Koneksi Kanal" },
];

/**
 * What: kerangka navigasi utama dengan sidebar desktop, drawer mobile, dan pemilih filter platform global
 * Why: menjaga konsistensi navigasi antar-modul mengikuti aturan desain pas-crm (datar dan responsif)
 */
export function AppShell({ judul, platform = "semua", onChangePlatform = null, children }) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerBuka, setDrawerBuka] = useState(false);
  const { mulaiNavigasi, denganLoading } = useGlobalLoading();

  async function tanganiLogout() {
    await denganLoading("Menutup sesi...", async () => {
      await panggilApi("/api/auth/logout", { method: "POST" });
      router.push("/login");
    });
  }

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-kertas text-ink">
      {/* Header mobile */}
      <header className="md:hidden bg-white border-b border-garis px-4 py-3 flex items-center justify-between">
        <LogoInti ukuran="sm" tampilkanLabel subjudul={judul} />
        <button
          type="button"
          onClick={() => setDrawerBuka((v) => !v)}
          className="px-3 py-1.5 text-xs font-medium border border-garis rounded bg-kertas text-ink"
        >
          {drawerBuka ? "Tutup" : "Menu"}
        </button>
      </header>

      {/* Sidebar desktop + drawer mobile */}
      <aside
        className={`${
          drawerBuka ? "block" : "hidden"
        } md:block w-full md:w-60 bg-white border-b md:border-b-0 md:border-r border-garis flex-shrink-0`}
      >
        <div className="p-4 border-b border-garis hidden md:block">
          <LogoInti ukuran="md" tampilkanLabel subjudul="INTI Analisis" />
        </div>
        <nav className="p-3 space-y-1">
          {MENU_NAVIGASI.map((item) => {
            const aktif = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => {
                  setDrawerBuka(false);
                  if (!aktif) mulaiNavigasi(`Membuka ${item.label}...`);
                }}
                className={`block px-3 py-2 rounded text-sm font-medium transition-colors ${
                  aktif
                    ? "bg-primer-muda text-primer-gelap border border-primer/20"
                    : "text-ink-soft hover:bg-kertas hover:text-ink"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="p-3 mt-2 border-t border-garis">
          <button
            type="button"
            onClick={tanganiLogout}
            className="w-full px-3 py-2 text-left text-xs font-medium text-bahaya hover:bg-bahaya-muda rounded"
          >
            Keluar Sesi
          </button>
        </div>
      </aside>

      {/* Area konten utama */}
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="bg-white border-b border-garis px-4 md:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-lg font-semibold text-ink">{judul}</h1>
          {onChangePlatform ? (
            <div className="flex items-center gap-2">
              <label htmlFor="filter-platform" className="text-xs text-ink-soft">
                Kanal:
              </label>
              <select
                id="filter-platform"
                value={platform}
                onChange={(e) => onChangePlatform(e.target.value)}
                className="text-xs font-medium border border-garis rounded px-2.5 py-1.5 bg-white text-ink"
              >
                {DAFTAR_PLATFORM.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>
        <main className="p-4 md:p-6 space-y-6 flex-1">{children}</main>
      </div>
    </div>
  );
}
