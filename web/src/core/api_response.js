import { NextResponse } from "next/server";

/**
 * What: kirim respons JSON sukses terstandarisasi ala pas-crm ({ success: true, message, data })
 * Why: memastikan seluruh API Route Next.js memakai kontrak respons yang seragam bagi frontend
 */
export function ok(data = null, message = "OK", status = 200) {
  return NextResponse.json({ success: true, message, data }, { status });
}

/**
 * What: kirim respons JSON gagal terstandarisasi ({ success: false, message, data })
 * Why: mencegah kebocoran stack trace mentah ke klien sekaligus menjaga pesan error konsisten
 */
export function fail(message = "Terjadi kesalahan", status = 400, data = null) {
  return NextResponse.json({ success: false, message, data }, { status });
}
