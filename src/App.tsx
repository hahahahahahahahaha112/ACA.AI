import { useCallback, useEffect, useRef, useState } from 'react';
import { MessageSquare } from 'lucide-react';
import type {
  AttachmentItem,
  AutomationSettings,
  ChatMessage,
  ChatMode,
  DiagnosticLog,
  PersistedAcaState,
} from './types';
import { BrandHeader } from './components/BrandHeader';
import { ChatView } from './components/ChatView';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  AutomationSettingsModal,
  CameraCaptureModal,
  ExamplesModal,
} from './components/SecondaryModals';
import { ToolsModal } from './components/ToolsModal';
import { ThreadsDrawer } from './components/ThreadsDrawer';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  generateOfflineLocalReply,
  INITIAL_PERSISTED_STATE,
  isImageGenerationPrompt,
  isValidPersistedState,
  migratePersistedState,
  upsertThreadFromMessages,
} from './utils/chatLogic';
import {
  estimateStorageSpace,
  readAtomicStorage,
  writeAtomicStorage,
} from './utils/storage';
import {
  formatBytes,
  formatTimeShort,
  sanitizeDownloadFilename,
  sanitizeUiLogText,
  validateAttachmentFile,
} from './utils/validation';

const STORAGE_KEY = 'aca_ai_state_v3';
const LEGACY_STORAGE_KEYS = ['aca_ai_state_v2', 'aca_ai_state_v1'];

type SpeechRecognitionCtor = new () => {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

async function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca berkas.'));
    reader.readAsDataURL(file);
  });
}

async function computeSha256Hex(text: string): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return 'unavailable';
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function AcaWorkspace() {
  const isOnline = useOnlineStatus();

  const [state, setState] = useState<PersistedAcaState>(() => {
    if (typeof window === 'undefined') return INITIAL_PERSISTED_STATE;
    const primaryRead = readAtomicStorage(
      window.localStorage,
      STORAGE_KEY,
      INITIAL_PERSISTED_STATE,
      isValidPersistedState
    );
    let candidate: unknown = primaryRead.data;
    let shouldPersist = primaryRead.recovered;

    // Seamless upgrade-install migration from v2/v1 if v3 is missing/empty
    if (!window.localStorage.getItem(STORAGE_KEY)) {
      for (const legacyKey of LEGACY_STORAGE_KEYS) {
        if (window.localStorage.getItem(legacyKey)) {
          const legacyRead = readAtomicStorage(
            window.localStorage,
            legacyKey,
            INITIAL_PERSISTED_STATE,
            isValidPersistedState
          );
          if (!legacyRead.recovered) {
            candidate = legacyRead.data;
            shouldPersist = true;
            break;
          }
        }
      }
    }

    const { state: migratedState, migrated, isolatedReset } = migratePersistedState(candidate);
    if (shouldPersist || migrated || isolatedReset) {
      writeAtomicStorage(window.localStorage, STORAGE_KEY, migratedState);
    }
    return migratedState;
  });

  const [activeMode, setActiveMode] = useState<ChatMode>('chat');
  const [composerText, setComposerText] = useState('');
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [voiceListening, setVoiceListening] = useState(false);
  const [diagnostics, setDiagnostics] = useState<DiagnosticLog[]>([]);
  const [storageInfo, setStorageInfo] = useState<{
    availableBytes: number | null;
    quotaBytes: number | null;
    usageBytes: number | null;
  }>({ availableBytes: null, quotaBytes: null, usageBytes: null });

  const [toolsOpen, setToolsOpen] = useState(false);
  const [threadsOpen, setThreadsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [examplesOpen, setExamplesOpen] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const lastPromptRef = useRef<string>('');
  const speechRef = useRef<{ stop: () => void } | null>(null);
  const objectUrlsRef = useRef<Set<string>>(new Set());
  const themeToggleLockRef = useRef<number>(0);

  const addLog = useCallback((level: DiagnosticLog['level'], message: string) => {
    const entry: DiagnosticLog = {
      id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      level,
      message: sanitizeUiLogText(message),
      timestamp: new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    };
    setDiagnostics((prev) => [entry, ...prev].slice(0, 40));
  }, []);

  // Sync Light / Matte Black Dark / System theme to document root with cleanup
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mode = state.settings.themeMode;
    const apply = (prefersDark: boolean) => {
      const resolved = mode === 'system' ? (prefersDark ? 'dark' : 'light') : mode;
      document.documentElement.dataset.theme = resolved;
    };
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    apply(Boolean(mq?.matches));
    if (mode !== 'system' || !mq) return;
    const listener = (e: MediaQueryListEvent) => apply(e.matches);
    mq.addEventListener?.('change', listener);
    return () => {
      mq.removeEventListener?.('change', listener);
    };
  }, [state.settings.themeMode]);

  // Keep Recent Chats threads synchronized when messages finish streaming
  useEffect(() => {
    if (isGenerating || state.messages.length === 0) return;
    setState((prev) => {
      const { threads, activeThreadId } = upsertThreadFromMessages(
        prev.threads,
        prev.activeThreadId,
        prev.messages
      );
      if (
        activeThreadId === prev.activeThreadId &&
        threads.length === prev.threads.length &&
        threads[0]?.messages.length === prev.threads[0]?.messages.length
      ) {
        return prev;
      }
      return { ...prev, threads, activeThreadId };
    });
  }, [state.messages, isGenerating]);

  // Atomic localStorage persistence (omit transient streaming flag)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (isGenerating) return;
    const res = writeAtomicStorage(window.localStorage, STORAGE_KEY, state);
    if (!res.ok) {
      setErrorBanner(sanitizeUiLogText(res.error || 'Gagal menyimpan riwayat lokal.'));
      addLog('error', `Gagal tulis atomik: ${res.error}`);
    }
  }, [state, isGenerating, addLog]);

  useEffect(() => {
    void estimateStorageSpace().then(setStorageInfo);
    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      speechRef.current?.stop();
      speechRef.current = null;
      objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      objectUrlsRef.current.clear();
    };
  }, []);

  const handlePickFiles = useCallback(
    async (fileList: FileList | null) => {
      if (!fileList || fileList.length === 0) return;
      const added: AttachmentItem[] = [];
      const availableSlots = Math.max(0, 4 - attachments.length);
      if (availableSlots === 0) { setErrorBanner('Maksimal 4 lampiran per pesan. Hapus lampiran lama untuk menambahkan file baru.'); return; }
      if (fileList.length > availableSlots) setErrorBanner(`Hanya ${availableSlots} slot lampiran yang tersisa.`);
      for (const file of Array.from(fileList).slice(0, availableSlots)) {
        const validation = validateAttachmentFile({
          name: file.name,
          type: file.type,
          size: file.size,
        });
        if (!validation.ok || !validation.kind || !validation.normalizedMime) {
          setErrorBanner(validation.error || 'File tidak valid.');
          addLog('warning', validation.error || 'Lampiran ditolak.');
          continue;
        }
        let previewUrl: string | undefined;
        try {
          if (validation.kind === 'image') {
            previewUrl = URL.createObjectURL(file);
            objectUrlsRef.current.add(previewUrl);
          }
          const existingBytes = attachments.reduce((sum, item) => sum + item.size, 0) + added.reduce((sum, item) => sum + item.size, 0);
          if (existingBytes + file.size > 20 * 1024 * 1024) {
            if (previewUrl) { URL.revokeObjectURL(previewUrl); objectUrlsRef.current.delete(previewUrl); }
            setErrorBanner('Total ukuran lampiran maksimal 20 MB per pesan.');
            continue;
          }
          const dataBase64 = await readFileAsBase64(file);
          added.push({
            id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: file.name,
            mimeType: validation.normalizedMime,
            size: file.size,
            previewUrl,
            dataBase64,
            kind: validation.kind,
          });
          addLog('info', `Lampiran siap: ${file.name} (${formatBytes(file.size)})`);
        } catch {
          if (previewUrl) { URL.revokeObjectURL(previewUrl); objectUrlsRef.current.delete(previewUrl); }
          setErrorBanner(`Gagal memproses berkas "${file.name}".`);
        }
      }
      if (added.length > 0) {
        setAttachments((prev) => [...prev, ...added].slice(0, 4));
      }
    },
    [addLog, attachments]
  );

  const handleRemoveAttachment = useCallback((id: string) => {
    setAttachments((prev) => {
      const target = prev.find((a) => a.id === id);
      if (target?.previewUrl) {
        URL.revokeObjectURL(target.previewUrl);
        objectUrlsRef.current.delete(target.previewUrl);
      }
      return prev.filter((a) => a.id !== id);
    });
  }, []);

  const clearAllAttachments = useCallback(() => {
    setAttachments((prev) => {
      for (const a of prev) {
        if (a.previewUrl) {
          URL.revokeObjectURL(a.previewUrl);
          objectUrlsRef.current.delete(a.previewUrl);
        }
      }
      return [];
    });
  }, []);

  const handleStop = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
      setIsGenerating(false);
      setState((prev) => ({
        ...prev,
        messages: prev.messages.map((m) => (m.isStreaming ? { ...m, isStreaming: false } : m)),
      }));
      addLog('info', 'Permintaan AI dibatalkan pengguna.');
    }
  }, [addLog]);

  const handleSend = useCallback(
    async (overrideText?: string) => {
      const textToSend = (overrideText ?? composerText).trim();
      if (!textToSend && attachments.length === 0) return;

      lastPromptRef.current = textToSend;
      setErrorBanner(null);

      const now = Date.now();
      const currentAttachments = [...attachments];
      const userMsg: ChatMessage = {
        id: `usr_${now}`,
        role: 'user',
        text: textToSend || 'Tolong analisis lampiran ini.',
        timestamp: formatTimeShort(now),
        createdAt: now,
        mode: activeMode,
        attachments: currentAttachments.map(({ id, name, mimeType, size, kind }) => ({
          id,
          name,
          mimeType,
          size,
          kind,
        })),
      };

      // True offline fallback
      if (!isOnline && state.settings.allowOfflineFallback) {
        const reply = generateOfflineLocalReply(userMsg.text, activeMode);
        const aiNow = Date.now();
        setState((prev) => ({
          ...prev,
          messages: [
            ...prev.messages,
            userMsg,
            {
              id: `ai_${aiNow}`,
              role: 'assistant',
              text: reply,
              timestamp: formatTimeShort(aiNow),
              createdAt: aiNow,
              mode: activeMode,
              isOfflineLocal: true,
            },
          ],
        }));
        if (!overrideText) setComposerText('');
        clearAllAttachments();
        addLog('warning', 'Offline: menggunakan Mode Offline Lokal.');
        return;
      }

      const aiMsgId = `ai_${now + 1}`;
      const historyPayload = state.messages.slice(-8).map((m) => ({
        role: m.role,
        text: m.text,
      }));

      setState((prev) => ({
        ...prev,
        messages: [
          ...prev.messages,
          userMsg,
          {
            id: aiMsgId,
            role: 'assistant',
            text: '',
            timestamp: formatTimeShort(now + 1),
            createdAt: now + 1,
            mode: activeMode,
            isStreaming: true,
          },
        ],
      }));
      if (!overrideText) setComposerText('');
      clearAllAttachments();

      setIsGenerating(true);
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const timeoutMs = Math.max(10, state.settings.requestTimeoutSec) * 1000;
      const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

      try {
        if (isImageGenerationPrompt(userMsg.text) && currentAttachments.length === 0) {
          setState((prev) => ({
            ...prev,
            messages: prev.messages.map((m) =>
              m.id === aiMsgId
                ? { ...m, type: 'image_gen', text: 'Sedang membuat gambar…', progress: 0.25 }
                : m
            ),
          }));

          const imgRes = await fetch('/api/generate-image', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({ prompt: userMsg.text }),
          });
          const imgJson = (await imgRes.json().catch(() => ({}))) as {
            imageUrl?: string;
            error?: string;
          };
          if (!imgRes.ok || !imgJson.imageUrl) {
            throw new Error(imgJson.error || `Gagal membuat gambar (HTTP ${imgRes.status}).`);
          }
          setState((prev) => ({
            ...prev,
            messages: prev.messages.map((m) =>
              m.id === aiMsgId
                ? {
                    ...m,
                    type: 'image_gen',
                    text: 'Selesai! Gambar berhasil dibuat:',
                    imageUrls: [imgJson.imageUrl!],
                    progress: null,
                    isStreaming: false,
                  }
                : m
            ),
          }));
          addLog('info', 'Gambar AI selesai dibuat.');
          return;
        }

        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            message: userMsg.text,
            mode: activeMode,
            stream: true,
            history: historyPayload,
            attachments: currentAttachments
              .filter((a) => Boolean(a.dataBase64))
              .map((a) => ({
                name: a.name,
                mimeType: a.mimeType,
                dataBase64: a.dataBase64,
              })),
          }),
        });

        const contentType = res.headers.get('content-type') || '';

        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error || `Gagal menghubungi AI (HTTP ${res.status}).`);
        }

        if (contentType.includes('text/event-stream') && res.body) {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          let accumulated = '';
          let streamError: string | null = null;

          const consumeSseEvent = (rawEvent: string) => {
            const data = rawEvent
              .split(/\r?\n/)
              .filter((line) => line.startsWith('data:'))
              .map((line) => line.slice(5).trim())
              .join('\n');
            if (!data) return;
            try {
              const payload = JSON.parse(data) as { type?: string; text?: string; error?: string };
              if (payload.type === 'delta' && typeof payload.text === 'string' && payload.text) {
                accumulated += payload.text;
                const snapshot = accumulated;
                setState((prev) => ({
                  ...prev,
                  messages: prev.messages.map((m) =>
                    m.id === aiMsgId ? { ...m, text: snapshot, isStreaming: true } : m
                  ),
                }));
              } else if (payload.type === 'error') {
                streamError = payload.error || 'Terjadi kesalahan saat menerima balasan AI.';
              }
            } catch {
              streamError = 'Format balasan AI tidak valid. Silakan kirim ulang.';
            }
          };

          try {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const events = buffer.split(/\r?\n\r?\n/);
              buffer = events.pop() ?? '';
              for (const rawEvent of events) consumeSseEvent(rawEvent);
            }
            buffer += decoder.decode();
            if (buffer.trim()) consumeSseEvent(buffer);
          } finally {
            reader.releaseLock();
          }

          if (streamError) throw new Error(streamError);
          if (!accumulated.trim()) throw new Error('AI mengakhiri stream tanpa mengirim jawaban. Silakan coba lagi.');

          setState((prev) => ({
            ...prev,
            messages: prev.messages.map((m) =>
              m.id === aiMsgId ? { ...m, text: accumulated, isStreaming: false } : m
            ),
          }));
          addLog('info', 'Balasan realtime AI selesai diterima.');
        } else {
          const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
          if (!data.text) {
            throw new Error(data.error || 'Respon AI kosong.');
          }
          setState((prev) => ({
            ...prev,
            messages: prev.messages.map((m) =>
              m.id === aiMsgId ? { ...m, text: data.text!, isStreaming: false } : m
            ),
          }));
        }
      } catch (err: unknown) {
        const isAbort = err instanceof Error && err.name === 'AbortError';
        const msg = isAbort
          ? 'Permintaan dihentikan atau melewati batas waktu.'
          : sanitizeUiLogText(err instanceof Error ? err.message : 'Gagal menerima jawaban AI.');

        setErrorBanner(msg);
        addLog(isAbort ? 'warning' : 'error', msg);
        setState((prev) => ({
          ...prev,
          messages: prev.messages.filter((m) => !(m.id === aiMsgId && !m.text)).map((m) =>
            m.id === aiMsgId ? { ...m, isStreaming: false } : m
          ),
        }));
      } finally {
        window.clearTimeout(timeoutId);
        abortControllerRef.current = null;
        setIsGenerating(false);
      }
    },
    [
      activeMode,
      addLog,
      attachments,
      clearAllAttachments,
      composerText,
      isOnline,
      state.messages,
      state.settings.allowOfflineFallback,
      state.settings.requestTimeoutSec,
    ]
  );

  const handleToggleVoice = useCallback(() => {
    if (voiceListening) {
      speechRef.current?.stop();
      speechRef.current = null;
      setVoiceListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Recognition = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!Recognition) {
      setErrorBanner(
        'Dikte suara langsung belum didukung browser ini. Gunakan Chrome Android atau ketik langsung.'
      );
      return;
    }

    try {
      const recognition = new Recognition();
      recognition.lang = 'id-ID';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript || '';
        if (transcript) {
          setActiveMode('voice');
          setComposerText((prev) => (prev ? `${prev} ${transcript}` : transcript));
          addLog('info', 'Transkripsi suara berhasil.');
        }
      };
      recognition.onerror = (ev) => {
        setErrorBanner(
          ev.error === 'not-allowed'
            ? 'Izin mikrofon ditolak. Aktifkan izin mikrofon di pengaturan perangkat untuk Voice Mode.'
            : `Voice Mode berhenti: ${ev.error}`
        );
        setVoiceListening(false);
      };
      recognition.onend = () => {
        setVoiceListening(false);
        speechRef.current = null;
      };
      speechRef.current = recognition;
      setVoiceListening(true);
      recognition.start();
    } catch {
      setErrorBanner('Tidak dapat memulai mikrofon. Periksa izin perangkat.');
      setVoiceListening(false);
    }
  }, [addLog, voiceListening]);

  const handleToggleTheme = () => {
    const now = Date.now();
    if (now - themeToggleLockRef.current < 250) return; // Anti double-tap guard
    themeToggleLockRef.current = now;
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        themeMode: prev.settings.themeMode === 'dark' ? 'light' : 'dark',
      },
    }));
  };

  const handleNewChat = () => {
    handleStop();
    clearAllAttachments();
    setErrorBanner(null);
    setComposerText('');
    setState((prev) => ({ ...prev, messages: [], activeThreadId: null }));
    addLog('info', 'Obrolan baru dimulai.');
  };

  const handleSelectThread = (threadId: string) => {
    handleStop();
    const target = state.threads.find((t) => t.id === threadId);
    if (!target) return;
    setState((prev) => ({ ...prev, messages: target.messages, activeThreadId: target.id }));
    setErrorBanner(null);
  };

  const handleTogglePinThread = (threadId: string) => {
    setState((prev) => ({
      ...prev,
      threads: prev.threads.map((t) => (t.id === threadId ? { ...t, pinned: !t.pinned } : t)),
    }));
  };

  const handleDeleteThread = (threadId: string) => {
    setState((prev) => ({
      ...prev,
      threads: prev.threads.filter((t) => t.id !== threadId),
      messages: prev.activeThreadId === threadId ? [] : prev.messages,
      activeThreadId: prev.activeThreadId === threadId ? null : prev.activeThreadId,
    }));
  };

  const handleDownloadImage = (dataUrl: string, filename: string) => {
    try {
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = sanitizeDownloadFilename(filename);
      document.body.appendChild(a);
      a.click();
      a.remove();
      addLog('info', `Gambar diunduh: ${sanitizeDownloadFilename(filename)}`);
    } catch {
      setErrorBanner('Gagal mengunduh gambar. Pastikan ruang penyimpanan cukup.');
    }
  };

  const handleDownloadTextFile = async (filename: string, content: string, mime = 'text/plain') => {
    const bytes = new Blob([content], { type: mime }).size;
    const est = await estimateStorageSpace();
    setStorageInfo(est);
    if (est.availableBytes !== null && est.availableBytes < bytes + 1024 * 64) {
      setErrorBanner('Ruang penyimpanan tidak mencukupi untuk menyimpan berkas ini.');
      return;
    }
    const blob = new Blob([content], { type: `${mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = sanitizeDownloadFilename(filename);
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
    addLog('info', `Berhasil menyimpan ${sanitizeDownloadFilename(filename)} (${formatBytes(bytes)})`);
  };

  const handleExportBackup = async () => {
    const raw = JSON.stringify(state, null, 2);
    const sha = await computeSha256Hex(raw);
    const wrapped = JSON.stringify(
      {
        app: 'ACA.AI',
        brand: 'LTF GROUP',
        schemaVersion: state.schemaVersion,
        exportedAt: new Date().toISOString(),
        sha256: sha,
        data: state,
      },
      null,
      2
    );
    await handleDownloadTextFile(`aca-ai-backup-${Date.now()}.json`, wrapped, 'application/json');
  };

  const handleImportBackup = async (file: File) => {
    const check = validateAttachmentFile({ name: file.name, type: file.type, size: file.size });
    if (!check.ok) {
      setErrorBanner(check.error || 'Backup tidak valid.');
      return;
    }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { data?: unknown };
      const candidate = parsed?.data ?? parsed;
      const { state: migrated, isolatedReset } = migratePersistedState(candidate);
      if (isolatedReset) {
        throw new Error('Struktur JSON backup tidak sesuai format ACA.AI.');
      }
      setState(migrated);
      addLog('info', `Backup "${file.name}" berhasil dipulihkan (schema v${migrated.schemaVersion}).`);
    } catch (err: unknown) {
      setErrorBanner(sanitizeUiLogText(err instanceof Error ? err.message : 'Gagal membaca backup JSON.'));
    }
  };

  return (
    <div className="aca-bg flex h-[100dvh] w-full flex-col overflow-hidden">
      <BrandHeader
        themeMode={state.settings.themeMode}
        onToggleTheme={handleToggleTheme}
        onNewChat={handleNewChat}
        onOpenThreads={() => setThreadsOpen(true)}
        onOpenTools={() => setToolsOpen(true)}
        onOpenAutomationSettings={() => setSettingsOpen(true)}
      />

      <main className="flex min-h-0 flex-1 flex-col">
          <ChatView
            messages={state.messages}
            activeMode={activeMode}
            isGenerating={isGenerating}
            isOnline={isOnline}
            errorBanner={errorBanner}
            attachments={attachments}
            composerText={composerText}
            voiceListening={voiceListening}
            onModeChange={setActiveMode}
            onComposerChange={setComposerText}
            onSend={handleSend}
            onStop={handleStop}
            onDismissError={() => setErrorBanner(null)}
            onRetryLast={() => {
              if (lastPromptRef.current) void handleSend(lastPromptRef.current);
            }}
            onPickFiles={(files) => void handlePickFiles(files)}
            onRemoveAttachment={handleRemoveAttachment}
            onToggleVoice={handleToggleVoice}
            onOpenCamera={() => setCameraOpen(true)}
            onOpenExamples={() => setExamplesOpen(true)}
            onDownloadMessage={(msg) =>
              void handleDownloadTextFile(`aca-ai-jawaban-${msg.id}.txt`, msg.text, 'text/plain')
            }
            onDownloadImage={handleDownloadImage}
          />
      </main>

      <ToolsModal
        open={toolsOpen}
        diagnostics={diagnostics}
        storageInfo={storageInfo}
        onClose={() => setToolsOpen(false)}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
      />

      <AutomationSettingsModal
        open={settingsOpen}
        settings={state.settings}
        onClose={() => setSettingsOpen(false)}
        onSave={(nextSettings: AutomationSettings) => {
          setState((prev) => ({ ...prev, settings: nextSettings }));
          addLog('info', 'Automation Settings diperbarui.');
        }}
        onOpenBackupRelease={() => setToolsOpen(true)}
      />


      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(file) => {
          const dt = new DataTransfer();
          dt.items.add(file);
          void handlePickFiles(dt.files);
        }}
      />

      <ExamplesModal
        open={examplesOpen}
        onClose={() => setExamplesOpen(false)}
        onPickPrompt={(prompt) => {
          setComposerText(prompt);
              }}
      />

      <ThreadsDrawer
        open={threadsOpen}
        threads={state.threads}
        activeThreadId={state.activeThreadId}
        onClose={() => setThreadsOpen(false)}
        onSelectThread={handleSelectThread}
        onNewChat={handleNewChat}
        onTogglePin={handleTogglePinThread}
        onDeleteThread={handleDeleteThread}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AcaWorkspace />
    </ErrorBoundary>
  );
}
