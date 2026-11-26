# Panduan Deploy `inti_analisis/web` ke Vercel (Gratis / Hobby)

Dokumen ini menjelaskan langkah menyiapkan database MongoDB Atlas, environment variables, dan proses upload proyek Next.js (`web/`) ke **Vercel**.

---

## 1. Persiapan MongoDB Atlas (Wajib sebelum Deploy)

1. **Izinkan Akses IP Serverless Vercel (`Network Access`)**:
   - Buka dashboard **MongoDB Atlas** -> **Security** -> **Network Access**.
   - Pastikan ada entri **`0.0.0.0/0`** (*Allow Access from Anywhere*).
   - *Alasan*: Vercel Functions menggunakan alamat IP dinamis yang selalu berganti; tanpa `0.0.0.0/0`, koneksi Mongoose dari Vercel akan gagal timeout.
2. **Siapkan Database Production & Akun Admin Pertama**:
   - Gunakan URI cluster Atlas yang sama, namun arahkan path DB ke nama production (mis. `inti_analisis`) atau sementara ke `inti_analisis_dev` bila masih tahap uji coba.
   - Jalankan inisialisasi indeks dan pembuatan user admin dari PC lokal ke URI production:
     ```bash
     cd inti_analisis/web
     # Pastikan MONGODB_URI dan MONGODB_DB_NAME mengarah ke DB target di env sementara atau .env lokal
     npm run db:migrate:prod
     npm run user:buat -- admin "Bung Admin" admin "<KATA_SANDI_KUAT>"
     ```
   - *Catatan*: `npm run db:migrate:prod` hanya membuat koleksi dan indeks secara non-destruktif; skrip `db:seed-dev` sengaja diblokir untuk database yang tidak berakhiran `*_dev` / `*_test`.

---

## 2. Opsi A: Upload & Deploy Otomatis via Dashboard Vercel (Disarankan)

1. Pastikan branch fitur sudah di-merge ke `main` di GitHub (`Mabot17/inti_analisis`) dan **tidak ada berkas `.env`** di git.
2. Buka [vercel.com/new](https://vercel.com/new) lalu pilih **Import Git Repository** -> pilih **`inti_analisis`**.
3. Pada bagian **Configure Project**:
   - **Framework Preset**: `Next.js`
   - **Root Directory**: klik **Edit** lalu pilih **`web`** *(wajib, karena Next.js berada di subfolder `web/`, bukan root repo)*.
   - **Build & Output Settings**: biarkan bawaan (`web/vercel.json` sudah mengatur `regions: ["sin1"]`, `npm ci`, dan `npm run build`).
4. Buka bagian **Environment Variables** dan isi daftar berikut untuk **Production** (dan **Preview** bila perlu):

   | Nama Variabel | Contoh / Keterangan | Wajib |
   | --- | --- | --- |
   | `MONGODB_URI` | Connection string `mongodb+srv://...` ke cluster Atlas | Ya |
   | `MONGODB_DB_NAME` | `inti_analisis` (production) atau `inti_analisis_dev` (uji) | Ya |
   | `JWT_SECRET` | String acak minimal 32–64 karakter (buat via `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`) | Ya |
   | `IG_APP_ID` | Instagram App ID (dari Meta -> Instagram API setup) untuk tombol OAuth | Disarankan |
   | `IG_APP_SECRET` | Instagram App Secret untuk menukar kode OAuth menjadi token 60 hari | Disarankan |
   | `IG_REDIRECT_URI` | Opsional, mis. `https://ruang.intisatu.com/auth/callback` (kosong = otomatis `<domain>/auth/callback`) | Opsional |
   | `IG_API_BASE_URL` | `https://graph.instagram.com` (atau `https://graph.facebook.com`) | Opsional |
   | `IG_API_VERSION` | `v22.0` | Opsional |
   | `IG_USER_ID` | ID numerik akun IG (terisi otomatis setelah login OAuth di `/kanal`) | Opsional |
   | `IG_ACCESS_TOKEN` | Token cadangan manual (otomatis tersimpan di MongoDB `channel_secrets` jika lewat OAuth `/kanal`) | Opsional |

5. Klik **Deploy** dan tunggu hingga status menjadi **Ready**.

---

## 3. Opsi B: Upload Langsung via Vercel CLI

Di mesin lokal sudah terpasang `vercel` CLI. Jalankan dari dalam folder `web/`:

```bash
cd "C:\Users\HP\Documents\BOT_TULISAN\inti_analisis\web"
vercel login
vercel link
```

Saat `vercel link` bertanya:
- *Set up and deploy?*: jawab **N** dulu jika ingin mengisi env sebelum deploy pertama, atau jawab **Y** lalu tambahkan env lewat `vercel env add`:

```bash
vercel env add MONGODB_URI production
vercel env add MONGODB_DB_NAME production
vercel env add JWT_SECRET production
vercel --prod
```

---

## 4. Verifikasi Setelah Tayang

1. Buka `https://<nama-proyek>.vercel.app/api/health`:
   - Harus menjawab HTTP **`200`** dengan JSON `{ "success": true, "data": { "status": "sehat", "database": "..." } }`.
2. Buka `https://<nama-proyek>.vercel.app/login`:
   - Pastikan Logo Kit INTISATU tampil, login memakai akun yang dibuat dengan `user:buat`, lalu cek dashboard `/`, `/konten`, `/komentar`, `/audiens`, dan `/produksi`.
3. Pastikan `https://<nama-proyek>.vercel.app/api/dashboard` tanpa login mengembalikan HTTP **`401`**.

---

## 5. Cara Kerja Hybrid dengan Python Engine Lokal

- Proyek di Vercel (`web/`) **tidak** menjalankan rendering Manim atau sinkronisasi massal berpaginasi.
- Python Engine di PC lokal (`engine/`) cukup dijalankan dengan `poetry run inti sync --platform instagram` (atau job Manim nanti) menuju **`MONGODB_URI` dan `MONGODB_DB_NAME` yang sama** dengan yang dipakai Vercel, sehingga hasil sync dari PC lokal langsung muncul di dashboard Vercel.
