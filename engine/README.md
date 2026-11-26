# `inti_analisis` — Python Engine (Poetry)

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
