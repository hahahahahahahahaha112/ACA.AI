import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return (
      <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-700">
        <Smartphone className="h-4 w-4" aria-hidden="true" />
        <span>Terpasang di layar utama</span>
      </div>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-2 rounded-xl bg-[#0067cc] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0058b0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0067cc]"
      >
        <Download className="h-4 w-4" aria-hidden="true" />
        <span>Pasang Aplikasi (PWA)</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="inline-flex items-center gap-2 rounded-xl border border-[#c5d9ef] bg-[#f4f9ff] px-3.5 py-2 text-xs font-semibold text-[#0c264f] transition hover:bg-[#e7f1fc] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0067cc]"
      >
        <Smartphone className="h-4 w-4 text-[#0067cc]" aria-hidden="true" />
        <span>{isIOS ? 'Cara Pasang di iOS' : 'Pasang ke Layar Utama'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Panduan Pasang Aplikasi"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#d2e2f2] bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-base font-bold text-[#0c264f]">
                Pasang ACA.AI di Smartphone
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Tutup panduan pasang"
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#5a6d85] hover:bg-[#eef5fc]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[#384b63]">
              {isIOS ? (
                <>
                  1. Ketuk tombol <strong>Bagikan (Share)</strong> di bilah bawah Safari.<br />
                  2. Gulir dan pilih <strong>Tambahkan ke Layar Utama</strong>.<br />
                  3. Ketuk <strong>Tambah</strong> untuk membuka ACA.AI seperti aplikasi asli.
                </>
              ) : (
                <>
                  1. Buka menu browser Chrome (<strong>⋮</strong>) di Android.<br />
                  2. Pilih <strong>Tambahkan ke layar utama</strong> atau <strong>Instal aplikasi</strong>.<br />
                  3. ACA.AI berjalan layar penuh tanpa bilah URL sambil menunggu build native APK.
                </>
              )}
            </p>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-4 w-full rounded-xl bg-[#0067cc] py-2.5 text-sm font-semibold text-white transition hover:bg-[#0058b0]"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
}
