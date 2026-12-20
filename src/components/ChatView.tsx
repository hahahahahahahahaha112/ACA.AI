import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  Code2,
  Copy,
  Download,
  FileAudio,
  FileText,
  Globe,
  FileVideo,
  Lightbulb,
  MessageCircle,
  Mic,
  MicOff,
  PenSquare,
  Plus,
  Send,
  Square,
  X,
} from 'lucide-react';
import type { AttachmentItem, ChatMessage, ChatMode } from '../types';
import { splitMarkdownCodeBlocks } from '../utils/chatLogic';
import { formatBytes } from '../utils/validation';

interface ChatViewProps {
  messages: ChatMessage[];
  activeMode: ChatMode;
  isGenerating: boolean;
  isOnline: boolean;
  errorBanner: string | null;
  attachments: AttachmentItem[];
  composerText: string;
  voiceListening: boolean;
  onModeChange: (mode: ChatMode) => void;
  onComposerChange: (text: string) => void;
  onSend: (overrideText?: string) => void;
  onStop: () => void;
  onDismissError: () => void;
  onRetryLast: () => void;
  onPickFiles: (files: FileList | null) => void;
  onRemoveAttachment: (id: string) => void;
  onToggleVoice: () => void;
  onOpenCamera: () => void;
  onOpenExamples: () => void;
  onDownloadMessage: (msg: ChatMessage) => void;
  onDownloadImage: (url: string, label: string) => void;
}

const TOP_CHIPS: Array<{ id: ChatMode; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'chat', label: 'Chat & Tanya', icon: MessageCircle },
  { id: 'code', label: 'Buat Kode', icon: Code2 },
  { id: 'summarize', label: 'Ringkas Teks', icon: PenSquare },
  { id: 'web', label: 'Cari Web', icon: Globe },
];

function renderFormattedInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-[#0f223d]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          className="rounded bg-[#edf4fb] px-1.5 py-0.5 font-mono text-[12.5px] text-[#0b4f91]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function FormattedText({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1 text-[13.5px] leading-[1.48] text-[#172334] sm:text-[14.5px]">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        const numbered = trimmed.match(/^(\d+)\.\s+(.*)$/);
        if (numbered) {
          return (
            <div key={i} className="flex gap-2 pl-0.5">
              <span className="min-w-[18px] shrink-0 font-medium tabular-nums text-[#20334d]">
                {numbered[1]}.
              </span>
              <span className="min-w-0 flex-1">{renderFormattedInline(numbered[2])}</span>
            </div>
          );
        }
        const bullet = trimmed.match(/^[-•*]\s+(.*)$/);
        if (bullet) {
          return (
            <div key={i} className="flex gap-2 pl-1">
              <span className="shrink-0 text-[#0067cc]" aria-hidden="true">•</span>
              <span className="min-w-0 flex-1">{renderFormattedInline(bullet[1])}</span>
            </div>
          );
        }
        return <p key={i}>{renderFormattedInline(trimmed)}</p>;
      })}
    </div>
  );
}

function CodeBlockCard({ code, language }: { code: string; language?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  return (
    <div className="my-2.5 overflow-hidden rounded-xl border border-[#d2e2f2] bg-[#f4f8fd]">
      <div className="flex items-center justify-between border-b border-[#dbe8f5] bg-[#eaf2fb] px-3 py-1.5">
        <span className="font-mono text-[11px] font-medium text-[#3b5472]">
          {language || 'code'}
        </span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label="Salin blok kode"
          className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-[#0067cc] transition hover:bg-white"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tersalin</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Salin</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-[12.5px] leading-relaxed text-[#0c264f]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function ChatView({
  messages,
  activeMode,
  isGenerating,
  isOnline,
  errorBanner,
  attachments,
  composerText,
  voiceListening,
  onModeChange,
  onComposerChange,
  onSend,
  onStop,
  onDismissError,
  onRetryLast,
  onPickFiles,
  onRemoveAttachment,
  onToggleVoice,
  onOpenCamera,
  onOpenExamples,
  onDownloadMessage,
  onDownloadImage,
}: ChatViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const hasMountedRef = useRef(false);
  const prevCountRef = useRef(messages.length);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      prevCountRef.current = messages.length;
      return;
    }
    if (messages.length > prevCountRef.current || isGenerating) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
    prevCountRef.current = messages.length;
  }, [messages.length, isGenerating]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isGenerating) {
      onStop();
      return;
    }
    if (!composerText.trim() && attachments.length === 0) return;
    onSend();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Non-blocking Connectivity / Error Banner */}
      {(!isOnline || errorBanner) && (
        <div className="mx-auto w-full max-w-4xl px-3 pt-2 sm:px-5">
          {!isOnline && (
            <div
              role="status"
              className="mb-1.5 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/95 px-3 py-2 text-xs font-medium text-amber-900"
            >
              <span className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                <span>Sedang offline — mode lokal aktif, riwayat tetap aman tersimpan.</span>
              </span>
            </div>
          )}
          {errorBanner && (
            <div
              role="alert"
              className="flex items-start justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                <span className="leading-relaxed">{errorBanner}</span>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={onRetryLast}
                  className="rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100"
                >
                  Coba Lagi
                </button>
                <button
                  type="button"
                  onClick={onDismissError}
                  aria-label="Tutup pemberitahuan kesalahan"
                  className="flex h-6 w-6 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Scrollable Chat Stream */}
      <div className="aca-scroll min-h-0 flex-1 overflow-y-auto px-3 pb-4 pt-3 sm:px-5">
        <div className="mx-auto flex min-h-full w-full max-w-4xl flex-col">
          {messages.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
              <img
                src="/assets/aca-mark.png"
                alt="ACA.AI"
                referrerPolicy="no-referrer"
                className="mb-3 h-12 w-12 object-contain"
              />
              <h1
                className="aca-greeting text-balance text-[28px] font-bold tracking-tight text-[#0c264f] sm:text-[32px]"
                data-testid="welcome-heading"
              >
                Hallo
              </h1>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                {TOP_CHIPS.map((chip) => {
                  const Icon = chip.icon;
                  const active = activeMode === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => {
                        onModeChange(chip.id);
                        inputRef.current?.focus();
                      }}
                      className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium whitespace-nowrap transition sm:text-[13px] ${
                        active
                          ? 'aca-chip-active border-[#0b6ef3]/45 bg-[#e6f2ff] text-[#0b6ef3] shadow-[0_1px_2px_rgba(11,110,243,0.08)]'
                          : 'aca-chip border-[#cfe0f0] bg-white/95 text-[#1d2e44] hover:border-[#b1cde8] hover:bg-white'
                      }`}
                    >
                      <Icon
                        className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-[#0b6ef3]' : 'text-[#0b6ef3]/85'}`}
                        aria-hidden="true"
                      />
                      <span>{chip.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <>
              {/* Compact shortcut chips bar when conversation is active */}
              <div className="mb-3.5 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
                {TOP_CHIPS.map((chip) => {
                  const Icon = chip.icon;
                  const active = activeMode === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => {
                        onModeChange(chip.id);
                        inputRef.current?.focus();
                      }}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium whitespace-nowrap transition sm:h-9 sm:px-3 sm:text-[13px] ${
                        active
                          ? 'aca-chip-active border-[#0b6ef3]/45 bg-[#e6f2ff] text-[#0b6ef3]'
                          : 'aca-chip border-[#cfe0f0] bg-white/90 text-[#1d2e44] hover:border-[#b1cde8] hover:bg-white'
                      }`}
                    >
                      <Icon
                        className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-[#0b6ef3]' : 'text-[#0b6ef3]/85'}`}
                        aria-hidden="true"
                      />
                      <span>{chip.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Messages */}
              <div className="space-y-3" data-testid="chat-messages">
                {messages.map((msg) => {
                  const isUser = msg.role === 'user';
                  if (isUser) {
                    return (
                      <div key={msg.id} className="flex flex-col items-end">
                        <div className="max-w-[85%] rounded-[18px] rounded-tr-[6px] bg-[#0b6ef3] px-4 py-3 text-[14.5px] leading-[1.48] text-white shadow-[0_2px_10px_rgba(11,110,243,0.18)] sm:max-w-[72%] sm:text-[15px]">
                          {msg.attachments && msg.attachments.length > 0 && (
                            <div className="mb-2 flex flex-wrap gap-1.5">
                              {msg.attachments.map((att) => (
                                <span
                                  key={att.id}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-2 py-1 text-[11.5px] text-white"
                                >
                                  {att.kind === 'audio' ? (
                                    <FileAudio className="h-3.5 w-3.5" aria-hidden="true" />
                                  ) : att.kind === 'video' ? (
                                    <FileVideo className="h-3.5 w-3.5" aria-hidden="true" />
                                  ) : (
                                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                                  )}
                                  <span className="max-w-[140px] truncate">{att.name}</span>
                                  <span className="opacity-80">{formatBytes(att.size)}</span>
                                </span>
                              ))}
                            </div>
                          )}
                          {msg.text && <p className="whitespace-pre-wrap break-words">{msg.text}</p>}
                        </div>
                        <span className="mt-1 pr-1 text-[11px] font-medium tabular-nums text-[#677990]">
                          {msg.timestamp}
                        </span>
                      </div>
                    );
                  }

                  const blocks = splitMarkdownCodeBlocks(msg.text);

                  return (
                    <div key={msg.id} className="flex items-start gap-2.5 sm:gap-3">
                      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#d6e5f3] bg-white shadow-[0_1px_3px_rgba(12,38,79,0.06)]">
                        <img
                          src="/assets/aca-mark.png"
                          alt="ACA.AI"
                          referrerPolicy="no-referrer"
                          className={`h-5 w-5 object-contain ${msg.isStreaming ? 'animate-pulse' : ''}`}
                        />
                      </div>
                      <div className="min-w-0 max-w-[88%] flex-1 sm:max-w-[80%]">
                        <div
                          className={`rounded-[18px] rounded-tl-[6px] border px-4 py-3.5 shadow-[0_2px_10px_rgba(12,38,79,0.04)] ${
                            msg.isError
                              ? 'border-rose-200 bg-rose-50/70'
                              : 'aca-bot-bubble border-[#d4e3f2] bg-white'
                          }`}
                        >
                          {msg.isOfflineLocal && (
                            <div className="mb-2 text-[11px] font-semibold text-amber-700">
                              Respons Mode Offline Lokal
                            </div>
                          )}
                          {blocks.length === 0 && msg.isStreaming ? (
                            <p className="text-sm text-[#4a607a]">Mengetik jawaban…</p>
                          ) : (
                            blocks.map((block, idx) =>
                              block.type === 'code' ? (
                                <CodeBlockCard key={idx} code={block.content} language={block.language} />
                              ) : (
                                <FormattedText key={idx} text={block.content} />
                              )
                            )
                          )}
                          {typeof msg.progress === 'number' && msg.progress < 1 && (
                            <div className="mt-2.5">
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--aca-surface-alt)]">
                                <div
                                  className="h-full rounded-full bg-[var(--aca-accent)] transition-all duration-300"
                                  style={{ width: `${Math.max(8, Math.round(msg.progress * 100))}%` }}
                                />
                              </div>
                            </div>
                          )}
                          {msg.imageUrls && msg.imageUrls.length > 0 && (
                            <div className="mt-3 space-y-2">
                              {msg.imageUrls.map((url, idx) => (
                                <div key={idx} className="overflow-hidden rounded-xl border border-[var(--aca-border)]">
                                  <img
                                    src={url}
                                    alt={`Gambar AI ${idx + 1}`}
                                    className="max-h-80 w-full object-contain bg-[var(--aca-surface-alt)]"
                                  />
                                  <div className="flex items-center justify-end gap-2 border-t border-[var(--aca-border)] px-3 py-2">
                                    <button
                                      type="button"
                                      onClick={() => onDownloadImage(url, `ACA_IMG_${msg.createdAt}_${idx + 1}.png`)}
                                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--aca-chip-active-bg)] px-3 text-xs font-semibold text-[var(--aca-chip-active-text)] hover:opacity-90"
                                    >
                                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span>Simpan Gambar</span>
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                          {msg.isStreaming && blocks.length > 0 && typeof msg.progress !== 'number' && (
                            <span
                              className="ml-1 inline-block h-3.5 w-1.5 animate-pulse rounded-sm bg-[#0b6ef3] align-middle"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                        {!msg.isStreaming && (
                          <div className="mt-1 flex items-center gap-3 pl-1 text-[11px] font-medium text-[#677990]">
                            <span className="tabular-nums">{msg.timestamp}</span>
                            <button
                              type="button"
                              onClick={() => onDownloadMessage(msg)}
                              aria-label="Simpan jawaban ini"
                              className="inline-flex items-center gap-1 text-[#4c6f96] transition hover:text-[#0b6ef3]"
                            >
                              <Download className="h-3 w-3" aria-hidden="true" />
                              <span>Simpan</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      {/* Bottom Composer Zone (Pre-chips + Single Pill Input) */}
      <div className="shrink-0 border-t border-[var(--aca-border-soft)] bg-[var(--aca-bg-end)]/90 px-3 pb-3 pt-2.5 backdrop-blur-sm sm:px-5">
        <div className="mx-auto w-full max-w-4xl">
          {/* Quick Utility Chips above Input */}
          <div className="mb-2 flex items-center gap-1.5 pb-0.5 sm:gap-2">
            <button
              type="button"
              onClick={onToggleVoice}
              className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[11.5px] font-medium whitespace-nowrap transition sm:gap-1.5 sm:px-3 sm:text-[12px] ${
                voiceListening
                  ? 'border-[#0b6ef3] bg-[#0b6ef3] text-white'
                  : 'aca-chip border-[#cfe0f0] bg-white text-[#1d2e44] hover:border-[#b0cde8]'
              }`}
            >
              {voiceListening ? (
                <MicOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Mic className="h-3.5 w-3.5 shrink-0 text-[#1d70c4]" aria-hidden="true" />
              )}
              <span>{voiceListening ? 'Stop' : 'Voice Mode'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenCamera}
              className="aca-chip inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-[#cfe0f0] bg-white px-2.5 text-[11.5px] font-medium text-[#1d2e44] whitespace-nowrap transition hover:border-[#b0cde8] sm:gap-1.5 sm:px-3 sm:text-[12px]"
            >
              <Camera className="h-3.5 w-3.5 shrink-0 text-[#1d70c4]" aria-hidden="true" />
              <span>Ambil Foto</span>
            </button>

            <button
              type="button"
              onClick={onOpenExamples}
              className="aca-chip inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-[#cfe0f0] bg-white px-2.5 text-[11.5px] font-medium text-[#1d2e44] whitespace-nowrap transition hover:border-[#b0cde8] sm:gap-1.5 sm:px-3 sm:text-[12px]"
            >
              <Lightbulb className="h-3.5 w-3.5 shrink-0 text-[#1d70c4]" aria-hidden="true" />
              <span>Contoh Perintah</span>
            </button>
          </div>

          {/* Pending Attachments Tray */}
          {attachments.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-2">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#cfe0f0] bg-white px-2.5 py-1.5 text-xs text-[#1c2f47]"
                >
                  {att.previewUrl && att.kind === 'image' ? (
                    <img
                      src={att.previewUrl}
                      alt={att.name}
                      className="h-7 w-7 rounded object-cover"
                    />
                  ) : (
                    <FileText className="h-4 w-4 text-[#0067cc]" aria-hidden="true" />
                  )}
                  <div className="max-w-[140px]">
                    <div className="truncate font-medium">{att.name}</div>
                    <div className="text-[10px] text-[#5a6d85]">{formatBytes(att.size)}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveAttachment(att.id)}
                    aria-label={`Hapus lampiran ${att.name}`}
                    className="flex h-6 w-6 items-center justify-center rounded-full text-[#5a6d85] hover:bg-[#eef4fb] hover:text-rose-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Single Capsule Chat Input */}
          <form
            onSubmit={handleSubmit}
            className="aca-input-shell flex h-[52px] items-center gap-1.5 rounded-full border border-[#d0e0f0] bg-white pl-2 pr-1.5 shadow-[0_3px_14px_rgba(12,38,79,0.06)] focus-within:border-[#76b3eb] focus-within:ring-2 focus-within:ring-[#0b6ef3]/15"
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,audio/*,video/*,application/pdf,application/json,text/*"
              className="hidden"
              onChange={(e) => {
                onPickFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Unggah file atau media"
              title="Unggah foto, audio, video, atau dokumen"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#3b526e] transition hover:bg-[#edf4fc]"
            >
              <Plus className="h-5 w-5 stroke-[1.9]" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onToggleVoice}
              aria-label={voiceListening ? 'Hentikan rekaman suara' : 'Gunakan mikrofon'}
              title={voiceListening ? 'Hentikan rekaman suara' : 'Dikte suara'}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition ${
                voiceListening
                  ? 'bg-rose-50 text-rose-600'
                  : 'text-[#4c617a] hover:bg-[#edf4fc]'
              }`}
            >
              {voiceListening ? (
                <MicOff className="h-[18px] w-[18px]" aria-hidden="true" />
              ) : (
                <Mic className="h-[18px] w-[18px]" aria-hidden="true" />
              )}
            </button>

            <input
              ref={inputRef}
              type="text"
              value={composerText}
              onChange={(e) => onComposerChange(e.target.value)}
              placeholder="Tanya ACA.AI..."
              aria-label="Tanya ACA.AI"
              className="min-w-0 flex-1 bg-transparent px-1 text-[14.5px] text-[#152233] placeholder:text-[#7c8fa6] focus:outline-none sm:text-[15px]"
            />

            <button
              type="submit"
              aria-label={isGenerating ? 'Hentikan permintaan AI' : 'Kirim pesan'}
              title={isGenerating ? 'Hentikan' : 'Kirim'}
              disabled={!isGenerating && !composerText.trim() && attachments.length === 0}
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition ${
                isGenerating
                  ? 'bg-rose-600 text-white hover:bg-rose-700'
                  : composerText.trim() || attachments.length > 0
                  ? 'bg-[#0067cc] text-white hover:bg-[#0058b0]'
                  : 'bg-[#0067cc]/85 text-white opacity-75 hover:opacity-100'
              }`}
            >
              {isGenerating ? (
                <Square className="h-4 w-4 fill-current" aria-hidden="true" />
              ) : (
                <Send className="h-4 w-4 translate-x-[0.5px]" aria-hidden="true" />
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
