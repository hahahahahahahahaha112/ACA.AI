import { useEffect, useState } from 'react';
import { History, MessageSquare, Pin, Plus, Search, Trash2, X } from 'lucide-react';
import type { ChatThread } from '../types';
import { filterAndSortThreads } from '../utils/chatLogic';

interface ThreadsDrawerProps {
  open: boolean;
  threads: ChatThread[];
  activeThreadId: string | null;
  onClose: () => void;
  onSelectThread: (threadId: string) => void;
  onNewChat: () => void;
  onTogglePin: (threadId: string) => void;
  onDeleteThread: (threadId: string) => void;
}

export function ThreadsDrawer({
  open,
  threads,
  activeThreadId,
  onClose,
  onSelectThread,
  onNewChat,
  onTogglePin,
  onDeleteThread,
}: ThreadsDrawerProps) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const list = filterAndSortThreads(threads, query);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Riwayat Percakapan"
    >
      <div className="aca-card flex h-full w-full max-w-sm flex-col border-l border-[#d2e2f2] bg-[#f4f8fc] shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-[#dbe8f5] bg-[var(--aca-surface)] px-4 py-3.5">
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-[#0b6ef3]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[var(--aca-text-primary)]">Recent Chats</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup riwayat percakapan"
            className="aca-icon-btn flex h-9 w-9 items-center justify-center rounded-full text-[#5a6d85] hover:bg-[#eef4fb]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="shrink-0 space-y-2.5 border-b border-[var(--aca-border)] bg-[var(--aca-surface)] px-4 py-3">
          <div className="aca-input-shell flex h-10 items-center gap-2 rounded-xl border border-[#d2e2f2] bg-[#f7fbff] px-3">
            <Search className="h-4 w-4 shrink-0 text-[#5a6d85]" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari riwayat percakapan..."
              aria-label="Cari riwayat percakapan"
              className="min-w-0 flex-1 bg-transparent text-xs text-[var(--aca-text-body)] outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onClose();
            }}
            className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--aca-accent)] text-xs font-semibold text-white transition hover:bg-[var(--aca-accent-hover)]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Obrolan Baru</span>
          </button>
        </div>

        <div className="aca-scroll min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
          {list.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--aca-border)] p-6 text-center text-xs text-[var(--aca-text-muted)]">
              {query.trim()
                ? 'Tidak ada percakapan yang cocok dengan pencarian.'
                : 'Belum ada riwayat percakapan tersimpan.'}
            </div>
          ) : (
            list.map((thread) => {
              const isActive = thread.id === activeThreadId;
              return (
                <div
                  key={thread.id}
                  className={`flex items-start gap-2 rounded-2xl border p-3 transition ${
                    isActive
                      ? 'border-[var(--aca-accent)] bg-[var(--aca-chip-active-bg)]'
                      : 'border-[var(--aca-border)] bg-[var(--aca-surface)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectThread(thread.id);
                      onClose();
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-1.5">
                      <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[var(--aca-accent)]" aria-hidden="true" />
                      <span className="truncate text-xs font-semibold text-[var(--aca-text-primary)]">
                        {thread.title}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[10.5px] text-[var(--aca-text-muted)]">
                      <span>{thread.messages.length} pesan</span>
                      <span>·</span>
                      <span>
                        {new Date(thread.updatedAt).toLocaleDateString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </button>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => onTogglePin(thread.id)}
                      aria-label={thread.pinned ? 'Lepas sematan' : 'Sematkan obrolan'}
                      className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
                        thread.pinned
                          ? 'bg-[var(--aca-accent)] text-white'
                          : 'text-[var(--aca-text-muted)] hover:bg-[var(--aca-surface-alt)]'
                      }`}
                    >
                      <Pin className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteThread(thread.id)}
                      aria-label="Hapus obrolan"
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--aca-text-muted)] transition hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
