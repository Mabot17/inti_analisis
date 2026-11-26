# 002 — Arsip Konten & Media Vault Big Data `inti_analisis`

| | |
|---|---|
| Status | Tahap 1 berjalan (Engine Media Vault + UI `/vault`) |
| Tanggal | 2026-11-26 |
| Branch | `feat/media-vault` |
| Kontrak Sebelumnya | [`001-inisialisasi-arsitektur-multiplatform.md`](001-inisialisasi-arsitektur-multiplatform.md) |
| Sample Uji Terbukti | `https://www.instagram.com/reel/DXesdsuEyyW/` (`konten_eksternal_id = 17997733475927725`) |

---

## 1. Latar Belakang & Temuan Uji Nyata

Sinkronisasi API awal sudah menarik `125` postingan dan `55` komentar asli akun `@intisatu` ke MongoDB `inti_analisis_dev`, namun baru menyimpan teks caption, permalink, dan angka metrik. Pada pengujian Graph API v22.0 terhadap 5 Reels terbaru `@intisatu` (termasuk sample `DXesdsuEyyW`):
- `4` dari `5` Reels mengembalikan **`media_url = null`** (`has_media_url: False`, `has_thumbnail_url: True`) karena Meta menyembunyikan URL MP4 untuk postingan yang memakai audio dari pustaka musik IG.
- Hanya postingan tertentu ber-audio original yang memiliki `media_url` langsung, dan URL CDN tersebut juga memiliki masa kedaluwarsa.
- Uji terisolasi memakai **`yt-dlp`** terhadap `https://www.instagram.com/reel/DXesdsuEyyW/` berhasil mengunduh **`DXesdsuEyyW.mp4` (`504.070` byte)** secara penuh dalam ~1 detik.

---

## 2. Arsitektur Big Data Konten (3 Tahap)

### Prinsip Penyimpanan
1. **Biner Berat di Local Media Vault (`engine/inti_outputs/vault/`)**:
   - File `.mp4`, slide gambar `.jpg` Carousel, dan `thumb.jpg` disimpan terstruktur per platform & folder post di PC lokal (diabaikan oleh `.gitignore`), **tidak** dimasukkan ke MongoDB Atlas gratis (`512 MB` limit).
2. **Metadata & Ekstraksi Teks di MongoDB (`konten_posts`)**:
   - MongoDB menyimpan `media_url`, `thumbnail_url`, `children_media[]`, serta subdokumen `arsip_media` (`status`, `metode`, `nama_folder`, `nama_berkas_utama`, `thumb_berkas`, `slide_berkas[]`, `ukuran_bytes`, `sha256`, `diarsip_pada`), plus ke depan `transkrip_teks` dan `ocr_teks`.

### Pentahapan
- **Tahap 1 (Sekarang)**:
  - Perluas `InstagramConnector` & `database.py` untuk menyimpan `thumbnail_url`, `media_url`, dan `children_media`.
  - Pasang `yt-dlp` via Poetry pada `engine/`.
  - Bangun `inti_engine/core/modules/media_vault/downloader.py` + perintah CLI `poetry run inti archive`:
    1. Gunakan `media_url` / `children` Graph API jika tersedia (`httpx` streaming).
    2. Jika `media_url` kosong, fallback otomatis ke `yt-dlp` memakai `konten_permalink` (dengan jeda aman dan idempoten).
    3. Simpan `thumb.jpg` dan `meta.json` untuk tiap post, lalu catat `arsip_media` ke MongoDB Atlas.
  - Tambah menu **`Vault Video` (`/vault`)** di `web/` yang menampilkan **card list video** seluruh postingan beserta filter status arsip, pemutar video lokal (`/api/vault/media/[folder]/[berkas]` saat dijalankan di PC lokal), fallback thumbnail di Vercel, metadata ukuran/metode, dan tautan risalah.
- **Tahap 2 (Lanjutan)**:
  - Ekstrak durasi/resolusi video, transkrip audio (`faster-whisper` lokal), OCR teks slide/layar, dan pemetaan ke 92 risalah `inti_repo`.
- **Tahap 3 (Opsional Storage Cloud)**:
  - Mirror selektif aset vault lokal ke Cloudflare R2 / S3 apabila ingin pemutaran video langsung dari domain `ruang.intisatu.com` saat PC lokal mati.
