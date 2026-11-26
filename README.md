# `inti_analisis`

Pusat analitik media sosial, inbox komentar & CRM pembaca aktif, serta mesin produksi konten otomatis berbasis Manim untuk ekosistem INTISATU.

Arsitektur lengkap dan keputusan teknis terdokumentasi di [`kontrak_ubahan/001-inisialisasi-arsitektur-multiplatform.md`](kontrak_ubahan/001-inisialisasi-arsitektur-multiplatform.md).

## Struktur Utama

- `web/`: Aplikasi Next.js Fullstack + MongoDB untuk deploy Vercel (dashboard KPI, katalog konten lintas platform, inbox komentar & balas komentar, audiens CRM, Kanban produksi). Panduan upload lengkap ada di [`web/DEPLOY_VERCEL.md`](web/DEPLOY_VERCEL.md).
- `engine/`: Engine Python lokal memakai Poetry (mengadopsi struktur FastFlow `splitbill_backend`) untuk sinkronisasi IG/FB/TikTok/YouTube, job terjadwal (`APScheduler`), analisis korpus INTI, dan render animasi **Manim**.
- `exports/` & `arsip/`: Arsip snapshot ekspor historis (Agustus–September 2025) dan catatan riset konten terdahulu.
- `kontrak_ubahan/`: Dokumen kontrak desain sebelum implementasi tiap fase besar.

## Menjalankan Engine Lokal

```bash
cd engine
poetry install
poetry run inti --help
poetry run inti check-env
poetry run pytest
```
