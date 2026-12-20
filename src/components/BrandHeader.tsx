import { useEffect, useRef, useState } from 'react';
import {
  History,
  Moon,
  MoreVertical,
  Plus,
  Settings,
  Sun,
  Wrench,
} from 'lucide-react';
import type { ThemeMode } from '../types';

interface BrandHeaderProps {
  themeMode: ThemeMode;
  onToggleTheme: () => void;
  onNewChat: () => void;
  onOpenThreads: () => void;
  onOpenTools: () => void;
  onOpenAutomationSettings: () => void;
}

export function BrandHeader({
  themeMode,
  onToggleTheme,
  onNewChat,
  onOpenThreads,
  onOpenTools,
  onOpenAutomationSettings,
}: BrandHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const themeLabel =
    themeMode === 'dark' ? 'Tema Gelap (Matte)' : themeMode === 'system' ? 'Tema Sistem' : 'Tema Terang';

  return (
    <header className="pt-safe relative z-40 shrink-0 border-b border-[#dde8f5]/80 bg-[#f6faff]/95 backdrop-blur-md">
      <div className="mx-auto flex h-[60px] w-full max-w-4xl items-center justify-between gap-2 px-2.5 sm:h-[64px] sm:px-5">
        {/* Left Brand Zone: Blue-Cyan Ribbon + ACA.AI + BY LTF GROUP + inline transparent neon green LTF badge */}
        <div className="flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center sm:h-10 sm:w-10">
            <img
              src="/assets/aca-mark.png"
              alt="Logo ACA.AI"
              referrerPolicy="no-referrer"
              className="h-8 w-8 object-contain sm:h-10 sm:w-10"
            />
          </div>
          <div className="flex shrink-0 flex-col leading-none">
            <div className="flex items-baseline text-[17px] font-extrabold tracking-tight sm:text-[21px]">
              <span className="aca-header-word text-[#0c264f]">ACA</span>
              <span className="text-[#12a5e8]">.AI</span>
            </div>
            <div className="mt-[2px] flex items-center gap-1">
              <span className="aca-subtitle whitespace-nowrap text-[8.5px] font-semibold tracking-[0.04em] text-[#405773] sm:text-[10px] sm:tracking-[0.06em]">
                BY LTF GROUP
              </span>
              <img
                src="/assets/ltf-chip.png"
                alt="LTF Group"
                referrerPolicy="no-referrer"
                className="h-[11px] w-auto shrink-0 object-contain drop-shadow-[0_0.5px_0.8px_rgba(24,52,12,0.55)] sm:h-[12px]"
              />
            </div>
          </div>
        </div>

        {/* Right Action Zone: Device Status Pill + New Chat (+) + More Menu (⋮) */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">

          <button
            type="button"
            onClick={onNewChat}
            aria-label="Obrolan baru"
            title="Obrolan baru"
            className="aca-icon-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#374a62] transition hover:bg-[#e5f0fb] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0b6ef3] sm:h-10 sm:w-10"
          >
            <Plus className="h-[18px] w-[18px] stroke-[1.9] sm:h-5 sm:w-5" aria-hidden="true" />
          </button>

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-label="Menu lainnya"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              title="Menu lainnya"
              className={`aca-more-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0b6ef3] sm:h-10 sm:w-10 ${
                menuOpen
                  ? 'bg-[#dce9f7] text-[#0c264f]'
                  : 'bg-[#e6eff9] text-[#28405d] hover:bg-[#dbe8f7]'
              }`}
            >
              <MoreVertical className="h-[18px] w-[18px] stroke-[2] sm:h-5 sm:w-5" aria-hidden="true" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                aria-label="Menu ACA.AI"
                className="absolute right-0 top-11 w-[304px] max-w-[calc(100vw-20px)] origin-top-right rounded-2xl border border-[#d6e4f3] bg-white p-2 shadow-[0_14px_38px_-10px_rgba(12,38,79,0.18)] sm:top-12 sm:w-[338px]"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenTools();
                  }}
                  className="aca-menu-tools flex w-full items-start gap-3 rounded-xl border border-[#d6e6f6] bg-[#edf4fc] px-3 py-2.5 text-left transition hover:bg-[#e2eefb] focus-visible:outline-2 focus-visible:outline-[#0b6ef3]"
                >
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center text-[#0b6ef3]">
                    <Wrench className="h-5 w-5 stroke-[2.1]" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[15px] font-semibold text-[#162233]">Tools</span>
                    <span className="block text-[12px] leading-snug text-[#465b75]">
                      Backup, diagnostik, dan informasi aplikasi
                    </span>
                  </span>
                </button>

                <div className="my-2 border-t border-[var(--aca-border)]" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenThreads();
                  }}
                  className="aca-menu-item flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[15px] font-medium text-[#1e2c3e] transition hover:bg-[#f2f7fd]"
                >
                  <History className="h-5 w-5 shrink-0 text-[#485d76]" aria-hidden="true" />
                  <span>Recent Chats</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onToggleTheme();
                  }}
                  className="aca-menu-item flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-[15px] font-medium text-[#1e2c3e] transition hover:bg-[#f2f7fd]"
                >
                  <span className="flex items-center gap-3">
                    {themeMode === 'dark' ? (
                      <Moon className="h-5 w-5 shrink-0 text-[#60a5fa]" aria-hidden="true" />
                    ) : (
                      <Sun className="h-5 w-5 shrink-0 text-[#485d76]" aria-hidden="true" />
                    )}
                    <span>{themeLabel}</span>
                  </span>
                  <span className="rounded-md bg-[var(--aca-surface-alt)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--aca-text-muted)]">
                    Ganti
                  </span>
                </button>


                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenAutomationSettings();
                  }}
                  className="aca-menu-item flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[15px] font-medium text-[#1e2c3e] transition hover:bg-[#f2f7fd]"
                >
                  <Settings className="h-5 w-5 shrink-0 text-[#485d76]" aria-hidden="true" />
                  <span>Automation Settings</span>
                </button>

              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
