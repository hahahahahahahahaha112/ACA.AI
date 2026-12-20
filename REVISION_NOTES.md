# Catatan Revisi ACA.AI v2.3.0

## Perubahan konsumen

- Alur kode aktivasi dihapus dari sumber aplikasi. Tidak ada halaman atau pemeriksaan aktivasi pada PWA maupun proyek Android native.
- PC Agent, tab Devices, Device Manager, Remote Screen, alamat desktop/LAN, dan tipe data pairing dihapus dari antarmuka konsumen. Migrasi data lokal membuang konfigurasi desktop lama.
- Tidak ada nama, ikon, atau pilihan provider AI di antarmuka aplikasi. APK tidak memuat API key provider.
- Chat tidak membutuhkan komputer pengguna. APK hanya menerima URL backend HTTPS cloud yang nyata; konfigurasi localhost, IP privat, dan placeholder ditolak saat build.
- Mode Cari Web kini benar-benar memasang alat pencarian web pada request, mengembalikan tautan sumber, dan memakai respons JSON agar sitasi tidak hilang pada stream.
- Model chat dan gambar diperbarui melalui konfigurasi server; SDK server diperbarui ke `@google/genai` 3.4.0. Riwayat interaksi provider dikirim dengan `store: false`.
- Streaming chat mengirim heartbeat SSE, menangani error event, abort/timeout, dan frame terakhir. Android juga menangani respons JSON non-stream untuk mode Cari Web.
- Native Android mendukung chat, mode kode/ringkasan/pencarian web, pembuatan gambar, riwayat chat, tema, dan pemilih hingga 4 lampiran (12 MB per file, 20 MB total).
- Riwayat native menggunakan satu envelope file ber-checksum dengan backup/restore; status streaming tidak dipulihkan sebagai request aktif. Pembatalan OkHttp dihubungkan ke pembatalan coroutine.
- Validasi lampiran diselaraskan antara PWA, Android, dan backend. File kosong, MIME yang tidak didukung, jumlah/ukuran berlebih, dan body terlalu besar ditolak dengan pesan yang jelas.
- Error provider dipetakan ke pesan netral agar detail provider/model tidak tampil pada UI. Respons API publik tidak menyertakan ID model.
- Rate limit mencakup batas per-IP dan batas global per instance; Render mengaktifkan trust proxy untuk memperoleh IP klien dari reverse proxy.
- Proyek Android native kini tersedia langsung di `android-app/`, bukan hanya sebagai template generator. Pipeline CI membangun satu APK universal, menjalankan unit/UI tests, memverifikasi package ID dan signature, serta membuat checksum.
- Target Android: min API 24, compile/target API 36, ARM 32/64-bit dan x86/x86_64. APK universal ditandatangani dengan keystore rilis milik penerbit.

## Pemeriksaan yang dilakukan dalam lingkungan ini

- 8 unit test TypeScript lulus.
- Transpile/syntax check 18 berkas TypeScript/TSX: tanpa diagnostic sintaks.
- JSON dan XML Android berhasil diparse.
- `bash -n scripts/build-release.sh` lulus.
- Parser Kotlin tidak menemukan kesalahan sintaks; kompilasi penuh tetap memerlukan Android/Compose dependencies. Proyek Android, konfigurasi Gradle, manifest, ikon, pipeline CI, dan skrip signing diperiksa secara statis.

## Status yang belum boleh diklaim lulus

- Build Vite penuh, `npm run lint`, kompilasi Kotlin/Gradle, unit test Android, instrumentation test emulator, build APK release, verifikasi APK ter-sign, dan pengujian perangkat belum dijalankan di lingkungan ini.
- Backend cloud belum dideploy. Pemilik layanan harus mengatur secret `GEMINI_API_KEY` di hosting dan mengonfigurasi domain HTTPS publik.
- APK release memerlukan keystore milik LTF GROUP. Simpan password/keystore sebagai secret CI atau file lokal yang tidak masuk repository; jangan kirim rahasianya melalui chat.
- Rate limit global saat ini berbasis memori satu instance. Untuk multi-instance, tambahkan Redis/API gateway, autentikasi atau anti-abuse (misalnya Play Integrity), dan pemantauan biaya.
- Proyek Android native tidak menampilkan kontrol PC atau aktivasi. Fitur kamera langsung dan input suara native tidak disediakan; lampiran dipilih melalui Android Storage Access Framework. PWA tetap menyediakan kemampuan browser yang didukung.

**Kesimpulan:** sumber dan pipeline rilis telah direvisi, tetapi belum ada APK final yang bisa dinyatakan siap distribusi sebelum backend cloud, keystore, build Android, dan pengujian perangkat berhasil.
