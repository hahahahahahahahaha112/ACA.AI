import type {
  AutomationSettings,
  ChatMessage,
  ChatMode,
  ChatThread,
  PersistedAcaState,
} from '../types';

export const CURRENT_SCHEMA_VERSION = 3;

export interface ParsedMessageBlock {
  type: 'text' | 'code';
  content: string;
  language?: string;
}

export function splitMarkdownCodeBlocks(raw: string): ParsedMessageBlock[] {
  const input = typeof raw === 'string' ? raw : '';
  const regex = /```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g;
  const blocks: ParsedMessageBlock[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null = null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      const before = input.slice(lastIndex, match.index).trim();
      if (before) blocks.push({ type: 'text', content: before });
    }
    blocks.push({
      type: 'code',
      language: (match[1] || 'text').trim(),
      content: (match[2] || '').replace(/\n$/, ''),
    });
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < input.length) {
    const tail = input.slice(lastIndex).trim();
    if (tail) blocks.push({ type: 'text', content: tail });
  }

  if (blocks.length === 0 && input.trim()) {
    blocks.push({ type: 'text', content: input.trim() });
  }

  return blocks;
}

export function isImageGenerationPrompt(raw: string): boolean {
  const q = raw.trim().toLowerCase();
  return (
    q.startsWith('buat gambar') ||
    q.startsWith('generate gambar') ||
    q.startsWith('bikin gambar') ||
    q.startsWith('lukis ') ||
    q.startsWith('/image ')
  );
}

export function deriveThreadTitle(messages: ChatMessage[]): string {
  const firstUser = messages.find((m) => m.role === 'user' && m.text.trim().length > 0);
  if (!firstUser) return 'Obrolan Baru';
  const cleaned = firstUser.text.replace(/\s+/g, ' ').trim();
  return cleaned.length > 42 ? `${cleaned.slice(0, 42).trim()}…` : cleaned;
}

export function upsertThreadFromMessages(
  threads: ChatThread[],
  activeThreadId: string | null,
  messages: ChatMessage[],
  nowMs: number = Date.now()
): { threads: ChatThread[]; activeThreadId: string | null } {
  if (messages.length === 0) {
    return { threads, activeThreadId: null };
  }
  const safeThreads = Array.isArray(threads) ? threads : [];
  const targetId = activeThreadId || `thr_${nowMs}_${Math.random().toString(36).slice(2, 6)}`;
  const existing = safeThreads.find((t) => t.id === targetId);
  const nextThread: ChatThread = existing
    ? {
        ...existing,
        title: existing.title === 'Obrolan Baru' ? deriveThreadTitle(messages) : existing.title,
        messages,
        updatedAt: nowMs,
      }
    : {
        id: targetId,
        title: deriveThreadTitle(messages),
        messages,
        pinned: false,
        createdAt: nowMs,
        updatedAt: nowMs,
      };

  const without = safeThreads.filter((t) => t.id !== targetId);
  const sorted = [nextThread, ...without]
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt)
    .slice(0, 40);
  return { threads: sorted, activeThreadId: targetId };
}

export function filterAndSortThreads(threads: ChatThread[], query: string): ChatThread[] {
  const q = query.trim().toLowerCase();
  const filtered = q
    ? threads.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.messages.some((m) => m.text.toLowerCase().includes(q))
      )
    : threads;
  return [...filtered].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
}

export function generateOfflineLocalReply(prompt: string, mode: ChatMode): string {
  const q = prompt.trim().toLowerCase();

  if (q.includes('mixing') || q.includes('cubase') || q.includes('audio')) {
    return [
      '[Mode Offline Lokal] Panduan singkat mixing audio:',
      '',
      '1. **Gain Staging:** Jaga puncak track di kisaran -12 dB hingga -6 dBFS.',
      '2. **Static Mix:** Atur fader & panning sebelum plugin EQ/kompresor.',
      '3. **EQ Pembersihan:** Gunakan low-cut pada instrumen non-bass (80–120 Hz).',
      '4. **Dinamika & Ekspor:** Kompres vokal/bass secukupnya dan cek loudness -14 LUFS.',
      '',
      'Hubungkan kembali jaringan untuk balasan realtime dari server AI.',
    ].join('\n');
  }

  if (mode === 'code' || q.includes('kode') || q.includes('script')) {
    return [
      '[Mode Offline Lokal] Contoh pemeriksaan koneksi layanan web:',
      '',
      '```javascript',
      'export async function checkService(baseUrl, timeoutMs = 4000) {',
      '  const controller = new AbortController();',
      '  const timer = setTimeout(() => controller.abort(), timeoutMs);',
      '  try {',
      '    const res = await fetch(`${baseUrl.replace(/\\/$/, "")}/health`, { signal: controller.signal });',
      '    return res.ok ? await res.json() : null;',
      '  } finally {',
      '    clearTimeout(timer);',
      '  }',
      '}',
      '```',
    ].join('\n');
  }

  return [
    '[Mode Offline Lokal] Perangkat sedang offline.',
    'Riwayat chat dan ekspor JSON tetap aman digunakan secara lokal.',
  ].join('\n');
}

export const INITIAL_MESSAGES: ChatMessage[] = [];

export const INITIAL_SETTINGS: AutomationSettings = {
  requestTimeoutSec: 150,
  allowOfflineFallback: true,
  themeMode: 'light',
};

export const INITIAL_PERSISTED_STATE: PersistedAcaState = {
  version: CURRENT_SCHEMA_VERSION,
  schemaVersion: CURRENT_SCHEMA_VERSION,
  messages: INITIAL_MESSAGES,
  threads: [],
  activeThreadId: null,
  settings: INITIAL_SETTINGS,
};

export function isValidPersistedState(value: unknown): value is PersistedAcaState {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Partial<PersistedAcaState>;
  return (
    (Array.isArray(obj.messages) || Array.isArray(obj.threads)) &&
    typeof obj.settings === 'object' &&
    obj.settings !== null
  );
}

/**
 * Migrasi skema aman (v1 / v2 -> v3) dengan fallback reset terisolasi bila payload rusak.
 * Menjaga riwayat percakapan lama dan membentuk daftar Recent Chats/Threads secara otomatis.
 */
export function migratePersistedState(
  raw: unknown,
  nowMs: number = Date.now()
): { state: PersistedAcaState; migrated: boolean; isolatedReset: boolean } {
  if (!isValidPersistedState(raw)) {
    return {
      state: { ...INITIAL_PERSISTED_STATE },
      migrated: false,
      isolatedReset: raw !== null && raw !== undefined,
    };
  }

  const obj = raw as Partial<PersistedAcaState>;
  const prevSchema =
    typeof obj.schemaVersion === 'number'
      ? obj.schemaVersion
      : typeof obj.version === 'number'
      ? obj.version
      : 1;

  const safeMessages = Array.isArray(obj.messages)
    ? obj.messages.filter(
        (m): m is ChatMessage =>
          Boolean(m) &&
          typeof m === 'object' &&
          typeof m.id === 'string' &&
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.text === 'string'
      )
    : [];

  let safeThreads: ChatThread[] = Array.isArray(obj.threads)
    ? obj.threads
        .filter(
          (t): t is ChatThread =>
            Boolean(t) &&
            typeof t === 'object' &&
            typeof t.id === 'string' &&
            typeof t.title === 'string' &&
            Array.isArray(t.messages)
        )
        .map((thread) => ({
          ...thread,
          messages: thread.messages
            .filter((m) => Boolean(m) && typeof m.id === 'string' && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string')
            .map((m) => ({ ...m, isStreaming: false })),
        }))
    : [];

  let activeThreadId = typeof obj.activeThreadId === 'string' ? obj.activeThreadId : null;

  // Migrate legacy flat messages into a Recent Chat thread automatically
  if (safeThreads.length === 0 && safeMessages.length > 0) {
    const upserted = upsertThreadFromMessages([], null, safeMessages, nowMs);
    safeThreads = upserted.threads;
    activeThreadId = upserted.activeThreadId;
  }
  if (!safeThreads.some((thread) => thread.id === activeThreadId)) {
    activeThreadId = safeThreads[0]?.id ?? null;
  }
  const activeThread = safeThreads.find((thread) => thread.id === activeThreadId);
  const restoredMessages = safeMessages.length > 0 ? safeMessages : (activeThread?.messages ?? []);

  const rawSettings = (obj.settings ?? {}) as Partial<AutomationSettings>;
  const themeMode =
    rawSettings.themeMode === 'dark' || rawSettings.themeMode === 'system' || rawSettings.themeMode === 'light'
      ? rawSettings.themeMode
      : 'light';

  const migratedState: PersistedAcaState = {
    version: CURRENT_SCHEMA_VERSION,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    messages: restoredMessages.map((m) => ({ ...m, isStreaming: false })),
    threads: safeThreads.slice(0, 40),
    activeThreadId,
    settings: {
      requestTimeoutSec: Number.isFinite(rawSettings.requestTimeoutSec)
        ? Math.min(180, Math.max(10, Number(rawSettings.requestTimeoutSec)))
        : INITIAL_SETTINGS.requestTimeoutSec,
      allowOfflineFallback: typeof rawSettings.allowOfflineFallback === 'boolean'
        ? rawSettings.allowOfflineFallback
        : INITIAL_SETTINGS.allowOfflineFallback,
      themeMode,
    },
  };

  return {
    state: migratedState,
    migrated: prevSchema < CURRENT_SCHEMA_VERSION ||
      'devices' in obj || 'commandQueue' in obj || 'toolHistory' in obj || 'snapshots' in obj ||
      'bridgeBaseUrl' in rawSettings || 'defaultDryRun' in rawSettings,
    isolatedReset: false,
  };
}
