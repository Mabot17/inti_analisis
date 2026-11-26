# 001 — Inisialisasi Arsitektur Multi-Platform `inti_analisis`

| | |
|---|---|
| Status | Disetujui untuk implementasi bertahap (Fase 1 berjalan) |
| Tanggal | 2026-11-26 |
| Lokasi Repo | `C:\Users\HP\Documents\BOT_TULISAN\inti_analisis` |
| Ruang Labs | `_inti_labs/projek/inti_analisis/README.md` |
| Referensi Acuan | `pas-crm` (DB/MongoDB/CRM), `splitbill-webadmin` (modularitas & security headers), `splitbill_backend` (Python Poetry FastFlow) |
| Target Platform | v1 aktif: **Instagram**; siap ekspansi tanpa bongkar skema: **Facebook, TikTok, YouTube** |

---

## 1. Latar Belakang & Tujuan

`inti_analisis` sebelumnya berupa sekumpulan skrip CLI Python tunggal (`ig_insight.py`, `ig_insight_vgpt.py`, `ig_insight_v_success.py`, `ig_insight_v1.py`, `ig_insight_v0.py`) yang menanyakan kredensial manual lewat `input()`, memfilter analisis mendalam hanya untuk `VIDEO` (Reels), hanya membaca agregat `comments_count` tanpa isi teks komentar, dan belum memiliki dashboard web (`index.html` masih `4 B`).

Di sisi lain, ekosistem induk **`intisatu.com`** (`inti_repo` dengan 92 risalah `0000..0091`, `intisatu_web`, `inti_ingatan`, `inti_tools`, `inti_visual`, dan `intiloka`) sudah berkembang jauh. `inti_analisis` perlu dirombak menjadi **Command Center Analitik, Inbox Komentar & CRM Pembaca, serta Mesin Produksi Konten (Manim)** yang menghubungkan interaksi media sosial langsung dengan korpus risalah INTISATU.

---

## 2. Keputusan Arsitektur Hasil Diskusi

### A. Pola Hybrid: Next.js Fullstack di Vercel + Engine Python Poetry di Lokal

| Keputusan | Alasan & Pertimbangan Teknis |
|---|---|
| **Web & API menyatu di `web/` (Next.js App Router, deploy Vercel)** | Mengadopsi semangat Laravel (frontend + backend dalam satu proyek). Menghilangkan CORS dan kebutuhan 2 deploy terpisah seperti di `pas-crm` (`frontend/` Vite + `backend/` Express). Route Handler `/api/...` berjalan di server Vercel dan terhubung langsung ke MongoDB Atlas gratis. Catatan: Next.js memakai React dan bundler bawaan (bukan Vite). |
| **Database MongoDB Atlas mengikuti disiplin `pas-crm`** | Memakai *lazy cached Mongoose connection* dengan pool kecil (`maxPoolSize: 3`, `minPoolSize: 1`, `serverSelectionTimeoutMS: 15000`) untuk mencegah `ECONNRESET` pada serverless. Runner `update_db/` (`000_base.js` idempoten & non-destruktif + `030_seed_dev.js` ber-guard ketat `*_dev`/`*_test` + `update_db_history`). Angka dashboard/KPI dihitung lewat *aggregation pipeline* di server. |
| **Gaya UI & keamanan mengadopsi `pas-crm` + `splitbill-webadmin`** | Tampilan datar tanpa gradasi, tipografi bersih, tanpa emoji, komponen modular (`core/`, `modules/`, `widgets/`), format respons seragam `{ success, message, data }`, login JWT + rate-limit, serta security headers ketat (CSP, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`). |
| **Engine berat tetap di Python lokal (`engine/`) memakai Poetry + pola FastFlow `splitbill_backend`** | Vercel paket gratis (Hobby) memiliki batas timeout serverless dan ukuran bundle, sehingga tidak cocok untuk penarikan massal berpaginasi maupun rendering video. Penarikan data IG/sosmed, snapshot berjadwal (`APScheduler`), analisis teks, dan rendering video **Manim** (`FFmpeg` + `Cairo/Pango` + `LaTeX`) dijalankan leluasa di PC lokal Bung melalui CLI Poetry (`poetry run inti ...`). |
| **Model data & konektor dibuat *platform-agnostic* sejak hari pertama** | Ekspansi ke **Facebook, TikTok, dan YouTube** tidak boleh memaksa migrasi ulang koleksi DB atau penulisan ulang UI. Seluruh koleksi memakai discriminator `platform` (`instagram`, `facebook`, `tiktok`, `youtube`) dan kunci unik majemuk `(platform, eksternal_id)`. Di sisi Python, `core/modules/connectors/` memakai pola *Adapter* dengan kontrak seragam di `base.py`. |
| **Satu master render Manim 9:16 untuk lintas platform** | Satu animasi vertikal `1080x1920` yang dirender Manim di lokal dapat dipetakan ke target multi-platform (**IG Reels, FB Reels, TikTok, YouTube Shorts**), lalu dashboard membandingkan performa tiap platform untuk naskah/risalah yang sama. |

### B. Batasan Nyata yang Diperhitungkan Sejak Awal

1. **Batasan Instagram Graph API soal Like vs Komentar**:
   - **Komentar** (dengan izin `instagram_business_manage_comments` / `instagram_manage_comments`): API menyediakan isi teks komentar, `username` pengomentar, timestamp, jumlah like komentar, serta balasan (`replies`), dan mendukung pengiriman balasan komentar via API.
   - **Like pada postingan**: API resmi hanya memberikan angka total (`like_count`), **tidak** membuka daftar akun yang menekan tombol Like (kebijakan privasi Meta). Oleh karena itu, CRM pembaca aktif (`Audiens`) dibangun dari riwayat **komentar** (dan DM bila kelak diaktifkan), sedangkan metrik **views, reach, likes, saves, shares, watch time** dipakai di level evaluasi konten & eksperimen hook.
2. **Keamanan `.env` yang Sudah Terdeteksi Terlacak di Git**:
   - Pemeriksaan `git ls-files` pada `2026-11-26` mendeteksi berkas `.env` (`465 B`) masih berada dalam indeks git bawaan repo `inti_analisis` (isi berkas **tidak** pernah dibaca).
   - Wajib menambahkan `.env*` ke `.gitignore`, lalu atas persetujuan Bung melepaskannya dari indeks git (`git rm --cached .env` tanpa menghapus berkas lokal) dan mempertimbangkan rotasi token bila repo pernah/akan dipush ke remote.
3. **Prasyarat Lokal Manim**:
   - Hasil pemeriksaan lingkungan awal (`2026-11-26`): terpasang `Python 3.11.7`, `Poetry 2.1.1`, `Node.js v24.21.0`, `npm 11.19.0`. Binary `ffmpeg` belum terdeteksi di `PATH` sistem sehingga perlu dipasang ketika masuk fase render Manim.

---

## 3. Struktur Direktori Target (`inti_analisis/`)

```text
inti_analisis/
├── README.md                          # Panduan arsitektur hybrid (Next.js Vercel + Engine Python Poetry Lokal)
├── .gitignore                         # Abaikan .env*, node_modules, .next, .venv, __pycache__, inti_outputs/, inti_logs/
├── .env                               # (Ada) Kredensial lokal (IG, MONGODB_URI) - tidak pernah di-commit
├── .env.example                       # Template aman variabel lingkungan
├── kontrak_ubahan/                    # (Pola pas-crm) Kontrak rancangan tiap fase perubahan besar
│   └── 001-inisialisasi-arsitektur-multiplatform.md
│
├── web/                               # [DEPLOY VERCEL — Root Directory: web/] Next.js App Router
│   ├── package.json                   # next, react, mongoose, jose/jwt, bcryptjs, recharts, tailwindcss
│   ├── next.config.mjs                # Security headers (CSP, X-Frame-Options, nosniff ala splitbill-webadmin)
│   ├── vercel.json
│   ├── .env.example                   # MONGODB_URI, JWT_SECRET, IG_ACCESS_TOKEN, IG_USER_ID
│   ├── update_db/                     # (Pola pas-crm) Runner migrasi idempoten & seed *_dev
│   │   ├── index.js
│   │   ├── lib/konteks.js
│   │   ├── 000_base.js                # Buat koleksi & compound index dari models/ (non-destruktif)
│   │   └── 030_seed_dev.js            # Seed dev dari ../exports/*.json ke DB *_dev (guard *_dev/*_test)
│   └── src/
│       ├── core/                      # db.js (pool 3), auth.js, api_response.js, app_formatter.js, constants.js
│       ├── models/                    # Sumber kebenaran tunggal skema MongoDB (lintas platform)
│       │   ├── Counter.js
│       │   ├── User.js
│       │   ├── ChannelAkun.js
│       │   ├── AkunSnapshot.js
│       │   ├── KontenPost.js
│       │   ├── KontenSnapshot.js
│       │   ├── Komentar.js
│       │   ├── Audiens.js
│       │   └── KontenAntrean.js
│       ├── server/
│       │   └── platforms/             # Adapter ringan sisi server Vercel (balas komentar dari web)
│       │       ├── index.js
│       │       └── instagram.js       # Aktif v1; slot facebook.js, tiktok.js, youtube.js menyusul
│       ├── app/                       # Halaman & API Route Next.js (1 server, nol CORS)
│       │   ├── layout.jsx             # Shell + filter global (Semua / IG / FB / TikTok / YT)
│       │   ├── page.jsx               # Dashboard KPI & perbandingan antar-platform
│       │   ├── login/page.jsx
│       │   ├── konten/page.jsx        # Katalog semua media + tautan ke risalah 0000..0091
│       │   ├── komentar/page.jsx      # Inbox komentar terpadu + balas + kirim ke antrean Manim
│       │   ├── audiens/page.jsx       # Jejak pembaca aktif lintas kanal
│       │   ├── produksi/page.jsx      # Kanban antrean konten & status render Manim lokal
│       │   └── api/                   # health, auth/login, dashboard, konten, komentar, audiens, produksi
│       ├── modules/                   # Hook/controller & komponen per fitur (pola splitbill-webadmin)
│       └── widgets/                   # StatCard, DataTable, StatusBadge, PlatformBadge, Chart, Modal
│
├── engine/                            # [LOKAL — PYTHON POETRY ALA FASTFLOW `splitbill_backend`]
│   ├── pyproject.toml                 # Poetry (^2.x), requires-python >=3.11, packages: inti_engine, inti_tools
│   ├── poetry.lock                    # Lockfile dependensi
│   ├── README.md                      # Panduan `poetry install`, `poetry run inti ...`, dan `poetry run pytest`
│   ├── inti_engine/                   # Setara `splitbill_api/`
│   │   ├── __init__.py
│   │   ├── main.py                    # Opsional server lokal FastAPI + APScheduler daemon
│   │   ├── database.py                # Koneksi pymongo & helper upsert idempoten berbasis (platform, eksternal_id)
│   │   └── core/
│   │       ├── config.py              # Satu pintu env ({**dotenv_values, **os.environ}) ala splitbill_backend
│   │       ├── .env.example
│   │       ├── jobs/                  # Penjadwalan APScheduler (jobs_config.py, sync_job.py, manim_job.py)
│   │       ├── modules/               # Kode domain terisolasi (`__init__.py` kosong)
│   │       │   ├── connectors/        # base.py + instagram/ (v1) + slot facebook/, tiktok/, youtube/
│   │       │   ├── sync/              # Orkestrasi sinkronisasi & impor exports lama
│   │       │   ├── manim_studio/      # worker.py, tema_inti.py, rujukan_risalah.py, scenes/
│   │       │   └── analisis/          # Hitung ER%, klasifikasi pertanyaan komentar, rekomendasi topik
│   │       ├── shared/                # DTO seragam & formatter
│   │       └── utils/                 # Helper httpx retry, logger, waktu Asia/Jakarta
│   ├── inti_tools/                    # Setara `splitbill_tools/` -> `[project.scripts] inti = "inti_tools.cli:main"`
│   │   ├── __init__.py
│   │   ├── cli.py                     # `inti sync`, `inti import-exports`, `inti manim`, `inti daemon`
│   │   ├── sync_commands.py
│   │   └── manim_commands.py
│   ├── inti_outputs/                  # Output render .mp4 Manim & hasil sync lokal (di-gitignore)
│   ├── inti_logs/                     # Log eksekusi scheduler/sync (di-gitignore)
│   ├── inti_changelog/                # Catatan perubahan engine
│   └── tests/                         # Uji `poetry run pytest`
│
├── exports/                           # (Ada) 15 JSON historis + CSV (cadangan & sumber seed awal)
├── arsip/                             # (Ada) Catatan riset konten lama (27-08-2025-result-noted.txt, dll.)
├── ig_api_doc.txt                     # (Ada) Referensi izin & respons IG API
└── _legacy_cli/                       # Arsip skrip lama (ig_insight*.py & index.html 4 B) setelah dipindahkan rapi
```

---

## 4. Rancangan Skema Koleksi MongoDB (Lintas Platform)

Mengikuti konvensi `pas-crm`: nama koleksi eksplisit, field berprefix domain, urutan internal memakai `Counter` (`nextSequence`/`nextNomor`), dan indeks unik majemuk berbasis `(platform, eksternal_id)` agar sinkronisasi ulang dari Python maupun Node.js selalu aman (*idempotent*).

| Koleksi | Kunci Unik / Indeks Utama | Field Inti |
|---|---|---|
| `counters` | `_id` (string nama urutan) | `seq` (`nextSequence`, `nextNomor`) |
| `users` | `user_username` | `user_id`, `user_username`, `user_nama`, `user_password_hash`, `user_role`, `user_aktif` |
| `channel_akuns` | `(platform, akun_eksternal_id)` | `akun_id`, `platform`, `akun_eksternal_id`, `akun_username`, `akun_nama`, `akun_aktif`, `akun_terakhir_sync` |
| `akun_snapshots` | `(platform, akun_eksternal_id, snapshot_tanggal)` | `platform`, `akun_eksternal_id`, `snapshot_tanggal`, `followers`, `following`, `media_count`, `reach`, `profile_views`, `raw_metrics` |
| `konten_posts` | `(platform, konten_eksternal_id)` | `konten_id`, `platform`, `konten_eksternal_id`, `akun_eksternal_id`, `konten_format` (`reel`/`short`/`video`/`image`/`carousel`/`text`), `konten_judul_caption`, `konten_permalink`, `konten_terbit_pada`, `risalah_kode` (`0000`..`0091`), `sumber_produksi` (`manim`/`remotion`/`manual`), `antrean_id`, `views`, `reach`, `likes`, `comments_count`, `shares`, `saves`, `total_interactions`, `watch_time_avg_sec`, `engagement_rate`, `platform_metrics`, `terakhir_sync_pada` |
| `konten_snapshots` | `(konten_id, snapshot_diambil_pada)` | `platform`, `konten_eksternal_id`, `snapshot_jendela` (`6h`/`24h`/`7d`/`manual`), `snapshot_diambil_pada`, metrik seragam + `platform_metrics` |
| `komentars` | `(platform, komentar_eksternal_id)` | `komentar_id`, `platform`, `komentar_eksternal_id`, `konten_eksternal_id`, `parent_komentar_eksternal_id`, `pengomentar_username`, `pengomentar_eksternal_id`, `komentar_teks`, `komentar_likes_count`, `komentar_dibuat_pada`, `komentar_status` (`baru`/`dibalas`/`ide_konten`/`arsip`), `komentar_balasan_teks`, `komentar_dibalas_pada` |
| `audiens` | `(platform, pengomentar_eksternal_id)` atau username terhubung | `audiens_id`, `audiens_nama_tampil`, `kanal_identitas[]`, `total_komentar`, `terakhir_interaksi_pada`, `catatan`, `topik_minat[]` |
| `konten_antreans` | `antrean_kode` (`ANT-0001` dst.) | `antrean_id`, `antrean_kode`, `antrean_judul`, `antrean_status` (`ide`/`skrip_siap`/`siap_render`/`render_selesai`/`terbit`/`dievaluasi`), `target_platforms[]`, `rasio` (`9:16`/`16:9`/`1:1`), `risalah_kode`, `sumber_komentar_id`, `skrip_hook`, `skrip_isi`, `manim_scene`, `output_berkas_lokal`, `varian_ab` |

---

## 5. Koneksi ke Ekosistem `BOT_TULISAN` & Standar Kode

1. **Hulu Konten (`../inti_repo/markdowns/`)**:
   - Modul `rujukan_risalah.py` di `engine/` membaca teks risalah `0000..0091` langsung dari sumber asli agar kutipan di video Manim atau draft balasan komentar tetap akurat 100% dan tidak mengarang teks.
2. **Publikasi Web (`../intisatu_web`)**:
   - Dashboard `konten/` menautkan performa postingan media sosial terhadap `risalah_kode` dan URL `intisatu.com/baca/...`.
3. **Standar Mutlak `_inti_labs` (`LARANGAN_DAN_ATURAN_LABS.md`)**:
   - Semua kode baru (`.py`, `.js`, `.jsx`) dan dokumentasi wajib **0% emoji**.
   - Setiap modul, kelas, dan fungsi baru wajib menyertakan docblock **`What:`** dan **`Why:`** berbahasa Indonesia yang jelas.
   - `.env` dan kredensial tidak pernah dibuka, dicetak, atau di-commit oleh agen.

---

## 6. Pentahapan Kerja & Kriteria Uji

### Fase 1 — Kontrak, Kebersihan Repo & Fondasi `engine/` Poetry *(Berjalan)*
- Buat branch fitur `feat/arsitektur-multiplatform` (tidak commit langsung ke `main`).
- Siapkan `.gitignore`, `.env.example`, `README.md` root, dan dokumen kontrak ini.
- Bangun kerangka `engine/` berbasis **Poetry** meniru `splitbill_backend`: `pyproject.toml`, `inti_engine/core/config.py` (`dotenv_values` + `os.environ`), `inti_tools/cli.py`, serta unit test awal `pytest`.
- **Kriteria lulus Fase 1**: `poetry install` (atau cek paket/struktur), `poetry run inti --help`, dan `poetry run pytest` lulus; audit `cek_tanpa_emoji.py` 0 temuan; `.env` tidak muncul di diff.

### Fase 2 — Konektor IG v1 (`engine/`) & Migrasi Data `exports/` ke MongoDB
- Implementasikan `connectors/base.py` dan `connectors/instagram/` (auto-load `.env`, profil, semua tipe media `VIDEO`/`IMAGE`/`CAROUSEL_ALBUM`, metrik insights, serta penarikan teks komentar & `replies` via `/{media_id}/comments`).
- Implementasikan `database.py` (`pymongo` upsert idempoten) dan `import_exports_lama.py` untuk mengimpor 15 berkas JSON historis dari `exports/`.
- Tambahkan penjadwalan APScheduler (`core/jobs/`) untuk snapshot berkala.
- **Kriteria lulus Fase 2**: uji mock API IG + idempotensi upsert di `pytest` lulus 100%, serta verifikasi koneksi token live aman tanpa mencetak rahasia.

### Fase 3 — Web Dashboard & MongoDB Runner (`web/` Next.js di Vercel)
- Bangun `web/` dengan Next.js App Router + Tailwind + Recharts + Mongoose (`core/db.js` pool 3, `update_db/000_base.js`, `030_seed_dev.js`).
- Sediakan halaman: `login`, `dashboard` (KPI & grafik lintas format), `konten` (filter risalah & format), `komentar` (inbox & balas komentar IG dari web), `audiens`, dan `produksi` (Kanban).
- **Kriteria lulus Fase 3**: `npm run db:migrate`, `npm run db:seed-dev` (hanya `*_dev`), `npm run build` lulus tanpa error, tampilan desktop & mobile terverifikasi bersih.

### Fase 4 — `manim_studio` (Lokal) & Loop Tertutup Produksi
- Lengkapi `ffmpeg` dan `manim` di lokal, buat `tema_inti.py`, `rujukan_risalah.py`, serta scene `kutipan_resonansi.py` dan `balasan_komentar.py` (`9:16`).
- Hubungkan worker Manim ke koleksi `konten_antreans` di MongoDB.

### Fase 5 — Ekspansi Konektor Multi-Platform
- Tambah `connectors/facebook/`, `connectors/tiktok/`, dan `connectors/youtube/` pada `engine/` serta adapter balas komentarnya di `web/src/server/platforms/`.
