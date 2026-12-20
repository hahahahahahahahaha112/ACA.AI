# Cara Mendapatkan File APK ACA.AI (Android 7.0 – 16+)

APK universal: satu file untuk semua HP Android (ARM 32/64-bit, x86). minSdk 24 (Android 7.0), target API 36 (Android 16).

## Opsi A — GitHub (paling mudah, tanpa install apa pun di PC)
1. Buat repository baru di GitHub (private juga boleh), upload seluruh isi proyek ini.
2. Buka tab **Actions** > **Build APK ACA.AI (siap instal, tanpa secret wajib)** > **Run workflow**.
3. Tunggu ±8–15 menit. Unduh **Artifacts > ACA-AI-APK** → ekstrak → `ACA.AI-v2.3.1-universal.apk`.
4. (Opsional, disarankan) Isi Settings > Secrets agar update bisa menimpa versi lama:
   `ACA_KEYSTORE_BASE64`, `ACA_KEYSTORE_PASSWORD`, `ACA_KEY_ALIAS`, `ACA_KEY_PASSWORD`.
   Tanpa secret ini, setiap build memakai kunci baru: HP harus uninstall versi lama dulu.
   `ACA_API_BASE_URL` (opsional) mengganti URL backend; default memakai Worker di dokumentasi.

## Opsi B — Build di komputer sendiri
Butuh JDK 17, Android SDK (`platforms;android-36`, `build-tools;36.0.0`), Gradle 8.11.1+.
```bash
export ANDROID_HOME=$HOME/Android/Sdk
./scripts/build-apk-local.sh
```
Hasil: `dist-android/ACA.AI-v2.3.1-universal.apk`. Keystore dibuat otomatis di `~/.aca-ai-keystore/` — **backup folder ini**.

## Cara instal di HP
1. Kirim APK ke HP (WhatsApp/Drive/kabel), buka file-nya.
2. Android 8+: izinkan "Instal aplikasi tidak dikenal" untuk aplikasi pembuka file (Files/Chrome) saat diminta. Android 7: Pengaturan > Keamanan > Sumber tidak dikenal.
3. Ketuk **Instal**. Jika Play Protect memperingatkan (karena APK di luar Play Store), pilih **Tetap instal**.
