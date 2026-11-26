# `inti_analisis` — Python Engine (Poetry)

> **Catatan Arsip & Status Aktif (`2026-11-26`)**: Folder `engine/` di `inti_analisis` **sengaja dipertahankan (tidak dihapus)** sebagai rujukan historis. Seluruh pengembangan aktif mesin selanjutnya (sync lintas platform, Media Vault, FastAPI UI lokal, dan produksi konten) kini **dipusatkan di repo privat terpisah `inti_mesin`** (`../inti_mesin`, GitHub privat `Mabot17/inti_mesin`).

Engine lokal berbasis Poetry dengan pola modular FastFlow (`inti_engine`, `inti_tools`, `core/jobs`, `core/modules`, `tests`).

## Perintah Dasar

```bash
poetry install
poetry run inti --help
poetry run inti check-env
poetry run pytest
```

Untuk mengaktifkan dependensi rendering animasi pada fase Manim (membutuhkan `ffmpeg` di `PATH` sistem):

```bash
poetry install --with manim
```
