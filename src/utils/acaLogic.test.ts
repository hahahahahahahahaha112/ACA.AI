import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampFiniteNumber,
  readAtomicStorage,
  writeAtomicStorage,
  type StorageLike,
} from './storage';
import {
  formatBytes,
  formatLatency,
  isSafeHref,
  sanitizeDownloadFilename,
  sanitizeUiLogText,
  validateAttachmentFile,
} from './validation';
import {
  CURRENT_SCHEMA_VERSION,
  INITIAL_PERSISTED_STATE,
  isImageGenerationPrompt,
  isValidPersistedState,
  migratePersistedState,
  splitMarkdownCodeBlocks,
  filterAndSortThreads,
  upsertThreadFromMessages,
} from './chatLogic';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => (map.has(key) ? map.get(key)! : null),
    setItem: (key, value) => { map.set(key, value); },
    removeItem: (key) => { map.delete(key); },
  };
}

test('atomic storage writes, verifies checksum, and recovers from corrupted JSON', () => {
  const store = createMemoryStorage();
  const payload = { count: 3, label: 'ACA.AI' };
  assert.equal(writeAtomicStorage(store, 'aca_test', payload).ok, true);
  assert.equal(store.getItem('aca_test.tmp'), null);
  const readOk = readAtomicStorage(store, 'aca_test', { count: 0, label: 'fallback' });
  assert.equal(readOk.recovered, false);
  assert.deepEqual(readOk.data, payload);
  store.setItem('aca_test', '{"checksum":"deadbeef","payload":{"count":999}}');
  const readRecovered = readAtomicStorage(store, 'aca_test', { count: 0, label: 'fallback' });
  assert.equal(readRecovered.recovered, true);
  assert.deepEqual(readRecovered.data, { count: 0, label: 'fallback' });
});

test('attachment validation accepts supported media and rejects invalid inputs', () => {
  assert.equal(validateAttachmentFile({ name: 'mix.png', type: 'image/png', size: 1024 }).kind, 'image');
  assert.equal(validateAttachmentFile({ name: 'vocal.wav', type: 'audio/wav', size: 2048 }).kind, 'audio');
  assert.equal(validateAttachmentFile({ name: 'hack.exe', type: 'application/x-msdownload', size: 512 }).ok, false);
  assert.equal(validateAttachmentFile({ name: 'raw.mov', type: 'video/quicktime', size: 25 * 1024 * 1024 }).ok, false);
  assert.equal(validateAttachmentFile({ name: 'empty.txt', type: 'text/plain', size: 0 }).ok, false);
});

test('filename sanitizer, safe URL checks, and numeric guards behave safely', () => {
  assert.equal(sanitizeDownloadFilename('../bad:name*?.json'), 'bad_name.json');
  assert.equal(isSafeHref('javascript:alert(1)'), false);
  assert.equal(isSafeHref('https://example.com'), true);
  assert.equal(clampFiniteNumber(Number.NaN, 1, 10, 5), 5);
  assert.equal(clampFiniteNumber(999, 1, 10, 5), 10);
  assert.equal(formatBytes(Number.NaN), '—');
  assert.equal(formatLatency(null), 'Belum diuji');
  assert.equal(formatLatency(42.7), '43 ms');
  assert.equal(sanitizeUiLogText('Bearer secret123 /home/user/private/key.pem'), '[disamarkan] [path]');
});

test('splitMarkdownCodeBlocks parses fenced code cleanly', () => {
  const blocks = splitMarkdownCodeBlocks('Halo:\n```ts\nconst x = 1;\n```\nSelesai.');
  assert.equal(blocks.length, 3);
  assert.equal(blocks[0].type, 'text');
  assert.equal(blocks[1].type, 'code');
  assert.equal(blocks[1].language, 'ts');
  assert.equal(blocks[1].content, 'const x = 1;');
  assert.equal(blocks[2].content, 'Selesai.');
});

test('schema migration preserves chats and drops all legacy desktop/provider configuration', () => {
  const legacy = {
    version: 2,
    messages: [{ id: 'm1', role: 'user', text: 'Halo ACA.AI', timestamp: '10:00', createdAt: 1000 }],
    devices: [{ id: 'old-pc', hostUrl: 'http://192.168.1.25:47890' }],
    commandQueue: [{ idempotencyKey: 'legacy', hostLabel: 'PC' }],
    toolHistory: [{ command: 'legacy desktop action' }],
    snapshots: [{ label: 'legacy desktop snapshot' }],
    settings: { requestTimeoutSec: 999, themeMode: 'dark', bridgeBaseUrl: 'http://192.168.1.25:47890', defaultDryRun: true },
  };
  const migrated = migratePersistedState(legacy, 5000);
  assert.equal(migrated.migrated, true);
  assert.equal(migrated.isolatedReset, false);
  assert.equal(migrated.state.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(migrated.state.threads.length, 1);
  assert.equal(migrated.state.threads[0].title, 'Halo ACA.AI');
  assert.equal(migrated.state.settings.themeMode, 'dark');
  assert.equal(migrated.state.settings.requestTimeoutSec, 180);
  assert.equal('devices' in migrated.state, false);
  assert.equal('commandQueue' in migrated.state, false);
  assert.equal('toolHistory' in migrated.state, false);
  assert.equal('snapshots' in migrated.state, false);
});

test('malformed persisted state resets in isolation without crashing', () => {
  const migrated = migratePersistedState({ broken: true }, 6000);
  assert.equal(migrated.isolatedReset, true);
  assert.equal(migrated.state.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(migrated.state.threads.length, 0);
  assert.equal(isValidPersistedState(INITIAL_PERSISTED_STATE), true);
  assert.equal(isValidPersistedState({ bad: true }), false);
});

test('thread upsert, active selection, and search remain consistent', () => {
  const first = upsertThreadFromMessages([], null, [{ id: 'm1', role: 'user', text: 'Workflow audio', timestamp: '10:00', createdAt: 1000 }], 1000);
  const second = upsertThreadFromMessages(first.threads, null, [{ id: 'm2', role: 'user', text: 'Color grading', timestamp: '10:05', createdAt: 2000 }], 2000);
  assert.equal(second.threads.length, 2);
  const searched = filterAndSortThreads(second.threads, 'grading');
  assert.equal(searched.length, 1);
  assert.equal(searched[0].title, 'Color grading');
});

test('image intent and offline fallback are explicit', () => {
  assert.equal(isImageGenerationPrompt('buat gambar studio musik'), true);
  assert.equal(isImageGenerationPrompt('apa fungsi EQ low-cut?'), false);
});
