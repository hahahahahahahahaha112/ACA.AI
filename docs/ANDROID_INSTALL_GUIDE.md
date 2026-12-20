# Panduan Instalasi & Verifikasi APK ACA.AI v2.3.0 (Android 7.0–16+)

## 1. Berkas Rilis
- `ACA.AI-v2.3.0-universal.apk` — satu APK universal untuk perangkat ARM 32-bit/64-bit dan x86/x86_64 yang didukung.

## 2. Verifikasi Signature & Checksum
```bash
sha256sum ACA.AI-v2.3.0-universal.apk
apksigner verify --verbose --print-certs ACA.AI-v2.3.0-universal.apk
```
Cocokkan SHA-256 sertifikat dan package name `com.ltfgroup.acaai` sebelum upgrade-install atau rollback.


## Pemeriksaan backend Cloudflare Worker

Sebelum build release, jalankan dari root repository:

```bash
ACA_API_BASE_URL="https://restless-wind-ba5aaca-ai-proxy.ltfcreativeproduction.workers.dev" ./scripts/test-worker.sh
```

Worker harus berhasil pada `GET /health`, streaming `POST /chat/stream`, dan `POST /image/generate`. Jika route POST mengembalikan error, periksa konfigurasi secret/upstream Worker sebelum menerbitkan APK.
