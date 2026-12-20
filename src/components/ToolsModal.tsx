import React, { useEffect, useRef, useState } from 'react';
import { Archive, Download, HardDrive, ShieldCheck, Smartphone, Upload, X } from 'lucide-react';
import type { AndroidReleaseInfo, DiagnosticLog } from '../types';
import { formatBytes } from '../utils/validation';
import { PWAInstallButton } from './PWAInstallButton';

interface ToolsModalProps {
  open: boolean;
  diagnostics: DiagnosticLog[];
  storageInfo: { availableBytes: number | null; quotaBytes: number | null; usageBytes: number | null };
  onClose: () => void;
  onExportBackup: () => Promise<void>;
  onImportBackup: (file: File) => Promise<void>;
}

export function ToolsModal({
  open,
  diagnostics,
  storageInfo,
  onClose,
  onExportBackup,
  onImportBackup,
}: ToolsModalProps) {
  const [androidInfo, setAndroidInfo] = useState<AndroidReleaseInfo | null>(null);
  const [loadingAndroidInfo, setLoadingAndroidInfo] = useState(false);
  const [downloadingBundle, setDownloadingBundle] = useState(false);
  const [downloadStatus, setDownloadStatus] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open || androidInfo) return;
    const controller = new AbortController();
    setLoadingAndroidInfo(true);
    fetch('/api/android/manifest-info', { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Metadata paket belum tersedia.'))))
      .then((data: AndroidReleaseInfo) => setAndroidInfo(data))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setDownloadStatus(error instanceof Error ? error.message : 'Gagal memuat metadata paket.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingAndroidInfo(false);
      });
    return () => controller.abort();
  }, [open, androidInfo]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const downloadSourceBundle = async () => {
    setDownloadingBundle(true);
    setDownloadStatus(null);
    try {
      const response = await fetch('/api/android/bundle');
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || `Gagal mengunduh paket (HTTP ${response.status}).`);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = androidInfo?.bundleFileName || 'ACA.AI-Android-Source.zip';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setDownloadStatus('Paket sumber Android berhasil diunduh. Ini arsip proyek, bukan APK instalasi.');
    } catch (error: unknown) {
      setDownloadStatus(error instanceof Error ? error.message : 'Gagal mengunduh paket sumber Android.');
    } finally {
      setDownloadingBundle(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Backup dan diagnostik ACA.AI"
    >
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-[#cfe0f0] bg-[#f4f8fc] shadow-2xl sm:max-h-[88vh] sm:rounded-3xl">
        <div className="flex shrink-0 items-center justify-between border-b border-[#dbe8f5] bg-white px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#e6f2fc] text-[#0b6ef3]">
              <HardDrive className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-bold text-[#0c264f]">Backup &amp; Diagnostik</h2>
              <p className="text-xs text-[#5a6d85]">Pengelolaan data lokal dan informasi versi aplikasi</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup panel" className="flex h-9 w-9 items-center justify-center rounded-full text-[#5a6d85] hover:bg-[#eef4fb]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="aca-scroll min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          <section className="rounded-2xl border border-[#cfe0f0] bg-white p-4">
            <div className="flex items-start gap-2.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e6f2fc] text-[#0b6ef3]">
                <Smartphone className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-[#0c264f]">Informasi paket Android</h3>
                <p className="mt-0.5 text-xs text-[#5a6d85]">Paket sumber proyek untuk proses build APK universal.</p>
              </div>
            </div>
            {loadingAndroidInfo && <p className="mt-3 text-xs text-[#5a6d85]">Memuat metadata…</p>}
            {androidInfo && (
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                <div className="rounded-xl bg-[#f4f8fc] p-2.5"><div className="text-[#5a6d85]">Versi</div><div className="mt-0.5 font-semibold text-[#0c264f]">{androidInfo.versionName}</div></div>
                <div className="rounded-xl bg-[#f4f8fc] p-2.5"><div className="text-[#5a6d85]">Android API</div><div className="mt-0.5 font-semibold text-[#0c264f]">{androidInfo.minSdk}–{androidInfo.targetSdk}</div></div>
                <div className="rounded-xl bg-[#f4f8fc] p-2.5"><div className="text-[#5a6d85]">Arsip</div><div className="mt-0.5 font-semibold text-[#0c264f]">{formatBytes(androidInfo.bundleSizeBytes)}</div></div>
                <div className="rounded-xl bg-[#f4f8fc] p-2.5"><div className="text-[#5a6d85]">File</div><div className="mt-0.5 font-semibold text-[#0c264f]">{androidInfo.includedFilesCount}</div></div>
              </div>
            )}
            {androidInfo && <p className="mt-3 break-all rounded-xl bg-[#f8fbff] p-2.5 font-mono text-[10px] text-[#45617f]">SHA-256: {androidInfo.bundleSha256}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" disabled={downloadingBundle} onClick={() => void downloadSourceBundle()} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#0b6ef3] px-4 text-xs font-semibold text-white hover:bg-[#095ed0] disabled:opacity-60">
                <Download className="h-4 w-4" aria-hidden="true" />
                {downloadingBundle ? 'Menyiapkan arsip…' : 'Unduh paket sumber Android'}
              </button>
              <PWAInstallButton />
            </div>
          </section>

          <section className="rounded-2xl border border-[#d2e2f2] bg-white p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-[#0c264f]">
              <Archive className="h-4 w-4 text-[#0b6ef3]" aria-hidden="true" />
              Backup &amp; pulihkan riwayat lokal (JSON)
            </div>
            <p className="mt-1 text-xs text-[#5a6d85]">Sisa ruang: {formatBytes(storageInfo.availableBytes)} · Terpakai: {formatBytes(storageInfo.usageBytes)}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => void onExportBackup()} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#cfe0f0] bg-[#f4f9ff] px-3.5 text-xs font-semibold text-[#0c264f] hover:bg-[#e5f0fc]">Ekspor Backup JSON</button>
              <input ref={importInputRef} type="file" accept="application/json,.json" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void onImportBackup(file); event.target.value = ''; }} />
              <button type="button" onClick={() => importInputRef.current?.click()} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#cfe0f0] bg-white px-3.5 text-xs font-semibold text-[#3f5672] hover:bg-[#f2f7fd]">
                <Upload className="h-3.5 w-3.5 text-[#0b6ef3]" aria-hidden="true" /> Impor Backup JSON
              </button>
            </div>
          </section>

          <section className="rounded-2xl border border-[#d2e2f2] bg-white p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-[#0c264f]">
              <ShieldCheck className="h-4 w-4 text-[#0b6ef3]" aria-hidden="true" /> Diagnostik runtime
            </div>
            <div className="mt-2.5 max-h-40 space-y-1.5 overflow-y-auto text-xs">
              {diagnostics.length === 0 ? <p className="text-[#5a6d85]">Belum ada catatan diagnostik terbaru.</p> : diagnostics.slice(0, 12).map((log) => (
                <div key={log.id} className="flex items-start justify-between gap-2 rounded-lg bg-[#f4f8fc] px-2.5 py-1.5">
                  <span className={log.level === 'error' ? 'text-rose-700' : log.level === 'warning' ? 'text-amber-800' : 'text-[#2d4461]'}>{log.message}</span>
                  <span className="shrink-0 font-mono text-[10px] text-[#6d8098]">{log.timestamp}</span>
                </div>
              ))}
            </div>
          </section>
          {downloadStatus && <p className="rounded-xl bg-white p-3 text-xs font-medium text-[#0b4f91]">{downloadStatus}</p>}
        </div>
      </div>
    </div>
  );
}
