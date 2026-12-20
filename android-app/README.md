# ACA.AI v2.3.0 — Proyek Android (Kotlin + Jetpack Compose + Material 3)

Dikembangkan untuk **LTF GROUP**.

## Pembaruan Utama v2.3.0
1. **Identitas Visual, Tema Terang & Matte Black Dark Mode**:
   - Mode Terang (`#F4F8FC` / `#E8F1FA`, aksen `#0B6EF3`) & Mode Gelap/Matte Black (`#0D1117` / `#141A23`, aksen `#3B82F6`) + opsi ikut sistem.
   - Layar awal bersih bertuliskan **"Hallo"**, ikon aplikasi vektor ACA.AI, dan header aman terhadap `fontScale` besar.
2. **Chat AI, Web Search, Lampiran & Image Generation**:
   - Streaming SSE token real-time melalui backend HTTPS; mode Cari Web memakai pencarian aktual dan mengembalikan sumber.
   - Pemilih hingga 4 lampiran (maks. 12 MB per file, 20 MB total) dengan validasi MIME dan ukuran. (`AcaAiEngine.kt`).
   - Generator gambar dengan progress, timeout, pembatalan, penanganan `OutOfMemoryError`/`IOException`, dan penyimpanan aman ke `MediaStore` (`IS_PENDING` + rollback).
3. **Migrasi Skema & Recent Chats/Threads (`AcaStorageMigration.kt`)**:
   - `schemaVersion = 3` dengan migrasi aman v1/v2 → v3 tanpa merusak data lama saat upgrade-install APK.
   - Daftar Recent Chats/Threads (judul otomatis, timestamp, pemilihan percakapan tersimpan) dengan fallback reset terisolasi bila JSON korup; status streaming tidak dipulihkan sebagai request aktif.
4. **Keamanan dan ketahanan**:
   - API key hanya berada di backend; HTTPS diwajibkan.
   - Riwayat disimpan atomik, timeout dibatasi, dan kesalahan jaringan ditampilkan secara jelas.
5. **Pengujian**:
   - SchemaMigrationTest.kt, StreamLimitTest.kt, AtomicHistoryStoreTest.kt, serta instrumentation test AcaFlowsTest.kt.

## Build APK Universal Ter-sign
Set ACA_API_BASE_URL to the real public HTTPS URL of the deployed ACA.AI cloud server first. The app no longer depends on a desktop PC or private LAN address. Kredensial layanan AI tetap di server dan tidak pernah ditanam dalam APK.
```bash
export ACA_API_BASE_URL="https://domain-backend-anda"
# Gradle 8.11.1, Android SDK API 36, JDK 17, apksigner, dan keystore release wajib tersedia.
./scripts/build-release.sh
```


## Cloudflare Worker route configuration

The native client uses `GET /health`, `POST /chat/stream`, and `POST /image/generate` on `ACA_API_BASE_URL`. Run `scripts/test-worker.sh` from the repository root to test the deployed Worker. The `/api/*` aliases are optional compatibility routes and are reported separately by the smoke-test script.
