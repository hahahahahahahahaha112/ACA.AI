# ACA.AI — LTF GROUP

ACA.AI adalah aplikasi chat AI dan workspace kreatif. Chat AI berjalan melalui backend cloud HTTPS; Integrasi komputer lokal tidak ditampilkan pada versi konsumen. Tidak ada kode aktivasi pengguna di proyek sumber ini.

## Menjalankan lokal untuk pengembangan

1. Node.js 22.12 atau lebih baru.
2. `npm install`
3. Salin `.env.example` menjadi `.env` dan isi secret layanan AI server (`GEMINI_API_KEY`) di hosting. Jangan pernah menaruh key di `src/`, `public/`, APK, atau variabel `VITE_*`.
4. `npm run dev`

## Deploy backend cloud

Deploy repository ini sebagai layanan Node.js dari Dockerfile/Render Blueprint. Atur secret layanan AI server (`GEMINI_API_KEY`) pada dashboard hosting. Model layanan AI dapat diatur secara internal tanpa rebuild. Endpoint pemeriksaan: `/api/health`. Backend menyajikan frontend dan endpoint AI dari origin yang sama. Gunakan HTTPS.

Variabel penting: `GEMINI_API_KEY` (wajib), `GEMINI_MODEL` dan `GEMINI_IMAGE_MODEL` adalah konfigurasi internal pengelola server, `PORT`, `ACA_RATE_LIMIT_CHAT`, `ACA_RATE_LIMIT_IMAGE`, `ACA_RATE_LIMIT_GLOBAL_CHAT`, `ACA_RATE_LIMIT_GLOBAL_IMAGE`, `ACA_RATE_LIMIT_WINDOW_MS`, `ACA_AI_TIMEOUT_MS`.

## Build APK universal

Proyek native Kotlin/Compose tersedia langsung di folder `android-app/`; pipeline CI membangun satu APK universal, menjalankan unit/UI tests, memverifikasi package ID dan tanda tangan, lalu menerbitkan checksum.

APK tidak boleh berisi API key penyedia AI. Build native membutuhkan URL publik backend: `ACA_API_BASE_URL=https://domain-backend-anda`. Build akan gagal jika URL kosong, placeholder, HTTP, localhost, atau jaringan privat; APK tidak boleh menunjuk ke desktop maupun LAN.

```bash
export ACA_API_BASE_URL="https://domain-backend-cloud-anda"
export ACA_KEYSTORE_PATH="release.keystore"
export ACA_KEYSTORE_PASSWORD="(isi secara lokal)"
export ACA_KEY_ALIAS="(isi secara lokal)"
export ACA_KEY_PASSWORD="(isi secara lokal)"
./scripts/build-release.sh
```

Untuk rilis ter-sign, siapkan keystore release dan variabel `ACA_KEYSTORE_PATH`, `ACA_KEYSTORE_PASSWORD`, `ACA_KEY_ALIAS`, `ACA_KEY_PASSWORD`. Jangan commit keystore atau secret ke Git. Workflow GitHub Actions membutuhkan secret `ACA_API_BASE_URL`, `ACA_KEYSTORE_BASE64`, `ACA_KEYSTORE_PASSWORD`, `ACA_KEY_ALIAS`, dan `ACA_KEY_PASSWORD`.

## Perilaku aplikasi mandiri

Chat, mode kode/ringkasan/pencarian web, lampiran, riwayat, dan pembuatan gambar memakai backend cloud. Antarmuka konsumen tidak menampilkan perangkat desktop atau pairing lokal. Saat offline, aplikasi hanya memberi respons lokal informatif; ia tidak berpura-pura bahwa model AI masih dapat diakses.

## Keamanan dan batas penggunaan

Server membatasi ukuran pesan/lampiran, jumlah lampiran, frekuensi per alamat IP, dan batas global per instance. Interaksi AI menggunakan mode penyimpanan non-persisten di penyedia; riwayat aplikasi disimpan lokal. Pembatasan in-memory ini cocok sebagai perlindungan dasar satu instance; untuk produksi multi-instance, gunakan rate limiter terdistribusi (Redis/managed gateway), autentikasi aplikasi/Play Integrity atau anti-abuse, pemantauan biaya, dan kebijakan privasi/retensi yang sesuai. Penggunaan AI tetap menimbulkan biaya API pada pemilik backend.

## Perintah

- `npm run dev` — development server
- `npm run build` — build frontend
- `npm run test` — unit tests
- `npm run lint` — TypeScript check


## Cloudflare Worker route configuration

The native client uses `GET /health`, `POST /chat/stream`, and `POST /image/generate` on `ACA_API_BASE_URL`. Run `scripts/test-worker.sh` from the repository root to test the deployed Worker. The `/api/*` aliases are optional compatibility routes and are reported separately by the smoke-test script.
