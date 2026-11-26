"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogoInti } from "@/widgets/LogoInti";
import { useGlobalLoading } from "@/widgets/LoadingProvider";
import { panggilApi } from "@/widgets/useApi";

/**
 * What: halaman login admin dengan validasi masukan dan umpan balik pesan error jelas
 * Why: melindungi dashboard privat agar hanya pengelola terotorisasi yang dapat mengakses data analitik dan komentar
 */
export default function HalamanLogin() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [memuat, setMemuat] = useState(false);
  const [galat, setGalat] = useState("");
  const { mulaiLoading } = useGlobalLoading();

  async function kirimLogin(e) {
    e.preventDefault();
    setGalat("");
    setMemuat(true);
    const tutup = mulaiLoading("Memverifikasi sesi admin...");
    const res = await panggilApi("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
    setMemuat(false);
    if (!res.ok) {
      tutup();
      setGalat(res.message);
      return;
    }
    router.push("/");
    setTimeout(tutup, 1500);
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-kertas p-4">
      <div className="w-full max-w-sm bg-white border border-garis rounded-lg p-6">
        <div className="flex flex-col items-center text-center pb-4 border-b border-garis">
          <LogoInti ukuran="lg" />
          <h1 className="mt-3 text-lg font-semibold text-ink">INTI Analisis</h1>
          <p className="text-xs text-ink-soft mt-1">
            Command Center analitik, komentar, dan antrean Manim INTISATU.
          </p>
        </div>

        {galat ? (
          <div className="mt-4 p-3 text-xs rounded border border-bahaya/20 bg-bahaya-muda text-bahaya">
            {galat}
          </div>
        ) : null}

        <form onSubmit={kirimLogin} className="mt-4 space-y-4">
          <div>
            <label htmlFor="username" className="block text-xs font-medium text-ink-soft mb-1">
              Username
            </label>
            <input
              id="username"
              type="text"
              required
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="admin"
              className="w-full px-3 py-2 text-sm border border-garis rounded bg-white text-ink focus:outline-none focus:border-primer"
            />
          </div>
          <div>
            <label htmlFor="password" className="block text-xs font-medium text-ink-soft mb-1">
              Kata Sandi
            </label>
            <input
              id="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-garis rounded bg-white text-ink focus:outline-none focus:border-primer"
            />
          </div>
          <button
            type="submit"
            disabled={memuat}
            className="w-full py-2 px-4 rounded bg-primer hover:bg-primer-gelap text-white text-sm font-medium disabled:opacity-60"
          >
            {memuat ? "Memeriksa..." : "Masuk"}
          </button>
        </form>
      </div>
    </div>
  );
}
