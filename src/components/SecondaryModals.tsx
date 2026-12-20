import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Lightbulb,
  RefreshCw,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { AutomationSettings } from '../types';
import { clampFiniteNumber } from '../utils/storage';

export function CameraCaptureModal({
  open,
  onClose,
  onCapture,
}: {
  open: boolean;
  onClose: () => void;
  onCapture: (file: File) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError(null);
    setReady(false);

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Kamera tidak didukung di browser ini. Gunakan tombol + untuk memilih foto.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setReady(true);
        }
      } catch (err: unknown) {
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Izin kamera ditolak. Aktifkan izin kamera pada pengaturan browser/perangkat Anda untuk mengambil foto langsung.'
            : 'Tidak dapat membuka kamera perangkat. Pastikan kamera tersedia atau unggah foto lewat tombol +.';
        setError(msg);
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [open]);

  if (!open) return null;

  const handleSnap = () => {
    const video = videoRef.current;
    if (!video || !ready) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `aca-foto-${Date.now()}.jpg`, { type: 'image/jpeg' });
        onCapture(file);
        onClose();
      },
      'image/jpeg',
      0.88
    );
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Ambil Foto"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[#d2e2f2] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#e5edf5] px-4 py-3">
          <div className="flex items-center gap-2 font-bold text-[#0c264f]">
            <Camera className="h-5 w-5 text-[#0067cc]" aria-hidden="true" />
            <span>Ambil Foto</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup kamera"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#5a6d85] hover:bg-[#eef5fc]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4">
          {error ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-900">
              {error}
            </div>
          ) : (
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-slate-900">
              <video
                ref={videoRef}
                playsInline
                muted
                className="h-full w-full object-cover"
              />
            </div>
          )}

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#cfe0f0] px-4 py-2 text-sm font-semibold text-[#3f5672] hover:bg-[#f2f7fd]"
            >
              Tutup
            </button>
            {!error && (
              <button
                type="button"
                disabled={!ready}
                onClick={handleSnap}
                className="rounded-xl bg-[#0067cc] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0058b0] disabled:opacity-60"
              >
                Jepret & Lampirkan
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ExamplesModal({
  open,
  onClose,
  onPickPrompt,
}: {
  open: boolean;
  onClose: () => void;
  onPickPrompt: (prompt: string) => void;
}) {
  if (!open) return null;

  const prompts = [
    {
      title: 'Workflow Mixing Audio',
      text: 'Buatkan checklist gain staging dan EQ vokal untuk project pop di Cubase 15.',
    },
    {
      title: 'Color Grading DaVinci',
      text: 'Jelaskan urutan node color grading natural untuk footage log 10-bit di DaVinci Resolve.',
    },
    {
      title: 'Kode TypeScript Bersih',
      text: 'Buatkan fungsi TypeScript untuk validasi ukuran file dan MIME type dengan AbortController.',
    },
    {
      title: 'Ringkas Catatan Produksi',
      text: 'Ringkas poin penting persiapan ekspor video 4K agar ringan di Premiere Pro.',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Contoh Perintah ACA.AI"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#d2e2f2] bg-white p-5 shadow-xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-base font-bold text-[#0c264f]">
            <Lightbulb className="h-5 w-5 text-[#0067cc]" aria-hidden="true" />
            <span>Contoh Perintah</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup contoh perintah"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#5a6d85] hover:bg-[#eef5fc]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-2.5">
          {prompts.map((item) => (
            <button
              key={item.title}
              type="button"
              onClick={() => {
                onPickPrompt(item.text);
                onClose();
              }}
              className="w-full rounded-xl border border-[#d5e5f4] bg-[#f7fbff] px-3.5 py-3 text-left transition hover:border-[#8bbce9] hover:bg-[#edf5fd]"
            >
              <div className="text-sm font-semibold text-[#0c264f]">{item.title}</div>
              <div className="mt-0.5 text-xs leading-relaxed text-[#4b627d]">{item.text}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function AutomationSettingsModal({
  open,
  settings,
  onClose,
  onSave,
  onOpenBackupRelease,
}: {
  open: boolean;
  settings: AutomationSettings;
  onClose: () => void;
  onSave: (next: AutomationSettings) => void;
  onOpenBackupRelease: () => void;
}) {
  const [draft, setDraft] = useState<AutomationSettings>(settings);

  useEffect(() => {
    if (open) {
      setDraft(settings);
    }
  }, [open, settings]);

  if (!open) return null;

  const handleSave = () => {
    onSave({
      ...draft,
      requestTimeoutSec: clampFiniteNumber(draft.requestTimeoutSec, 10, 180, 150),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Automation Settings"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#d2e2f2] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#e5edf5] px-5 py-3.5">
          <div className="flex items-center gap-2 font-bold text-[#0c264f]">
            <Settings className="h-5 w-5 text-[#0067cc]" aria-hidden="true" />
            <span>Automation Settings</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#5a6d85] hover:bg-[#eef5fc]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-[#3f5672]">
              Tema Tampilan
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(['light', 'dark', 'system'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setDraft({ ...draft, themeMode: mode })}
                  className={`h-9 rounded-xl border text-xs font-semibold transition ${
                    draft.themeMode === mode
                      ? 'border-[#0b6ef3] bg-[#0b6ef3] text-white'
                      : 'border-[#cfe0f0] bg-[#f8fbff] text-[#354c68] hover:bg-[#e8f1fa]'
                  }`}
                >
                  {mode === 'light' ? 'Terang' : mode === 'dark' ? 'Gelap Matte' : 'Sistem'}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="timeout-sec" className="mb-1 block text-xs font-semibold text-[#3f5672]">
                Timeout Request (detik)
              </label>
              <input
                id="timeout-sec"
                type="number"
                min={10}
                max={180}
                value={draft.requestTimeoutSec}
                onChange={(e) =>
                  setDraft({ ...draft, requestTimeoutSec: Number(e.target.value) })
                }
                className="h-10 w-full rounded-xl border border-[#cfe0f0] bg-[#f8fbff] px-3 text-sm tabular-nums text-[#0c264f] focus:border-[#0067cc] focus:outline-none"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#e0ebf6] bg-[#f7fbff] px-3.5 py-2.5">
            <div>
              <div className="text-sm font-semibold text-[#0c264f]">Mode offline lokal otomatis</div>
              <div className="text-xs text-[#5a6d85]">Berikan panduan lokal berlabel jelas saat tanpa internet.</div>
            </div>
            <input
              type="checkbox"
              checked={draft.allowOfflineFallback}
              onChange={(e) => setDraft({ ...draft, allowOfflineFallback: e.target.checked })}
              className="h-4 w-4 accent-[#0b6ef3]"
            />
          </label>


          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenBackupRelease();
            }}
            className="flex w-full items-center justify-between rounded-xl border border-[#cfe0f0] bg-[#edf5fd] px-3.5 py-2.5 text-left text-xs font-semibold text-[#005cb8] hover:bg-[#e1eefc]"
          >
            <span className="inline-flex items-center gap-2">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>Buka Backup, Diagnostics & Unduh Paket Android</span>
            </span>
            <span>→</span>
          </button>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#cfe0f0] px-4 py-2 text-sm font-semibold text-[#3f5672] hover:bg-[#f2f7fd]"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="rounded-xl bg-[#0067cc] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0058b0]"
            >
              Simpan
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

