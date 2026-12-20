export const MAX_ATTACHMENT_SIZE_BYTES = 12 * 1024 * 1024; // 12 MB per file; total per request is capped by server at 20 MB

const ALLOWED_MIME_PREFIXES = ['image/', 'audio/', 'video/', 'text/'];
const ALLOWED_MIME_EXACT = new Set([
  'application/pdf',
  'application/json',
  'application/xml',
  'text/csv',
]);

export function classifyMimeType(mimeType: string): 'image' | 'audio' | 'video' | 'document' {
  const clean = (mimeType || '').toLowerCase().split(';')[0].trim();
  if (clean.startsWith('image/')) return 'image';
  if (clean.startsWith('audio/')) return 'audio';
  if (clean.startsWith('video/')) return 'video';
  return 'document';
}

export function validateAttachmentFile(file: {
  name: string;
  type: string;
  size: number;
}): { ok: boolean; error?: string; kind?: 'image' | 'audio' | 'video' | 'document'; normalizedMime?: string } {
  const size = Number(file.size);
  if (!Number.isFinite(size) || size <= 0) {
    return { ok: false, error: `File "${file.name}" kosong atau tidak valid.` };
  }
  if (size > MAX_ATTACHMENT_SIZE_BYTES) {
    return {
      ok: false,
      error: `Ukuran "${file.name}" (${formatBytes(size)}) melebihi batas 12 MB.`,
    };
  }

  let mime = (file.type || '').toLowerCase().split(';')[0].trim();
  if (!mime) {
    const ext = file.name.toLowerCase().split('.').pop() || '';
    if (ext === 'json') mime = 'application/json';
    else if (ext === 'txt' || ext === 'md' || ext === 'log') mime = 'text/plain';
    else if (ext === 'pdf') mime = 'application/pdf';
    else if (ext === 'png' || ext === 'jpg' || ext === 'jpeg' || ext === 'webp') mime = `image/${ext === 'jpg' ? 'jpeg' : ext}`;
    else if (ext === 'wav' || ext === 'mp3' || ext === 'm4a' || ext === 'ogg') mime = `audio/${ext}`;
    else if (ext === 'mp4' || ext === 'webm' || ext === 'mov') mime = `video/${ext}`;
  }

  const allowed =
    ALLOWED_MIME_EXACT.has(mime) || ALLOWED_MIME_PREFIXES.some((prefix) => mime.startsWith(prefix));

  if (!allowed) {
    return {
      ok: false,
      error: `Tipe file "${mime || 'tidak dikenal'}" tidak didukung. Gunakan foto, audio, video, PDF, TXT, atau JSON.`,
    };
  }

  return {
    ok: true,
    kind: classifyMimeType(mime),
    normalizedMime: mime,
  };
}

export function sanitizeDownloadFilename(name: string, fallback = 'aca-ai-export.txt'): string {
  const cleaned = (name || '')
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_')
    .replace(/\s+/g, '-')
    .replace(/\.{2,}/g, '.')
    .replace(/_{2,}/g, '_')
    .replace(/^[._-]+|[._-]+$/g, '')
    .replace(/_\./g, '.')
    .slice(0, 96);
  return cleaned || fallback;
}

export function isSafeHref(url: string): boolean {
  try {
    const parsed = new URL(url, 'https://example.invalid');
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function formatBytes(bytes: number | null | undefined): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatLatency(ms: number | null | undefined): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return 'Belum diuji';
  return `${Math.round(ms)} ms`;
}

export function formatTimeShort(timestampMs: number): string {
  if (!Number.isFinite(timestampMs)) return '';
  return new Date(timestampMs).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).toUpperCase();
}

export function sanitizeUiLogText(text: string): string {
  return (text || '')
    .replace(/(?:AIza|sk-|Bearer\s+|token["']?\s*[:=]\s*["']?)[A-Za-z0-9._-]+/gi, '[disamarkan]')
    .replace(/\/[a-zA-Z0-9._/-]{14,}/g, '[path]')
    .slice(0, 240);
}
