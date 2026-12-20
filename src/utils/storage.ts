export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

interface AtomicEnvelope<T> {
  checksum: string;
  savedAt: number;
  payload: T;
}

export function computeSimpleChecksum(raw: string): string {
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function writeAtomicStorage<T>(
  storage: StorageLike,
  key: string,
  payload: T
): { ok: boolean; error?: string } {
  const tempKey = `${key}.tmp`;
  try {
    const serializedPayload = JSON.stringify(payload);
    const envelope: AtomicEnvelope<T> = {
      checksum: computeSimpleChecksum(serializedPayload),
      savedAt: Date.now(),
      payload,
    };
    const rawEnvelope = JSON.stringify(envelope);

    // 1. Write to temp slot first
    storage.setItem(tempKey, rawEnvelope);

    // 2. Verify readback integrity before swapping
    const checkRaw = storage.getItem(tempKey);
    if (checkRaw !== rawEnvelope) {
      storage.removeItem(tempKey);
      return { ok: false, error: 'Verifikasi tulis atomik gagal.' };
    }

    // 3. Swap into primary key and clear temp slot
    storage.setItem(key, rawEnvelope);
    storage.removeItem(tempKey);
    return { ok: true };
  } catch (err: unknown) {
    try {
      storage.removeItem(tempKey);
    } catch {
      // Ignore cleanup failures
    }
    const msg = err instanceof Error ? err.message : 'Gagal menyimpan data lokal.';
    return { ok: false, error: msg };
  }
}

export function readAtomicStorage<T>(
  storage: StorageLike,
  key: string,
  fallback: T,
  validator?: (value: unknown) => value is T
): { data: T; recovered: boolean } {
  try {
    const raw = storage.getItem(key);
    if (!raw) return { data: fallback, recovered: false };

    const parsed = JSON.parse(raw) as Partial<AtomicEnvelope<T>>;
    if (!parsed || typeof parsed !== 'object' || !('payload' in parsed) || typeof parsed.checksum !== 'string') {
      return { data: fallback, recovered: true };
    }

    const serializedPayload = JSON.stringify(parsed.payload);
    if (computeSimpleChecksum(serializedPayload) !== parsed.checksum) {
      return { data: fallback, recovered: true };
    }

    if (validator && !validator(parsed.payload)) {
      return { data: fallback, recovered: true };
    }

    return { data: parsed.payload as T, recovered: false };
  } catch {
    return { data: fallback, recovered: true };
  }
}

export function clampFiniteNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export async function estimateStorageSpace(): Promise<{
  availableBytes: number | null;
  quotaBytes: number | null;
  usageBytes: number | null;
}> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return { availableBytes: null, quotaBytes: null, usageBytes: null };
  }
  try {
    const est = await navigator.storage.estimate();
    const quota = typeof est.quota === 'number' && Number.isFinite(est.quota) ? est.quota : null;
    const usage = typeof est.usage === 'number' && Number.isFinite(est.usage) ? est.usage : null;
    const available = quota !== null && usage !== null ? Math.max(0, quota - usage) : null;
    return { availableBytes: available, quotaBytes: quota, usageBytes: usage };
  } catch {
    return { availableBytes: null, quotaBytes: null, usageBytes: null };
  }
}
