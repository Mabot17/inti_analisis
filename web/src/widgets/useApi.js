"use client";

/**
 * What: helper pemanggil API terstandarisasi di sisi klien yang menangani 401 dan JSON error dengan aman
 * Why: mewarisi pola api_service.js splitbill-webadmin agar komponen UI tidak mengulang try/catch fetch
 */
export async function panggilApi(url, opsi = {}) {
  try {
    const resp = await fetch(url, {
      ...opsi,
      headers: {
        "Content-Type": "application/json",
        ...(opsi.headers || {}),
      },
    });
    const json = await resp.json().catch(() => null);
    if (resp.status === 401 && typeof window !== "undefined") {
      if (!window.location.pathname.startsWith("/login")) {
        window.location.href = "/login";
      }
      return { ok: false, status: 401, message: json?.message || "Sesi berakhir", data: null };
    }
    if (!resp.ok || !json?.success) {
      return {
        ok: false,
        status: resp.status,
        message: json?.message || `Gagal memproses permintaan (${resp.status})`,
        data: json?.data || null,
      };
    }
    return { ok: true, status: resp.status, message: json.message, data: json.data };
  } catch {
    return {
      ok: false,
      status: 0,
      message: "Koneksi ke server terputus. Periksa jaringan Anda.",
      data: null,
    };
  }
}
