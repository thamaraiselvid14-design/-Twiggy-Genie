import React, { useEffect, useRef, useState } from 'react';
import { Globe, Check, ChevronDown } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext.jsx';

export default function LanguageSelector({ variant = 'default', compact = true }) {
  const { currentLanguage, languages, setLanguage, autoDetectSpokenLanguage, setAutoDetectSpokenLanguage } =
    useLanguage();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const onDocClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const btnClasses =
    variant === 'dark'
      ? 'border-white/15 bg-white/10 hover:bg-white/20 text-white'
      : 'border-theme-subtle bg-theme-surface hover:bg-theme-surface-muted text-theme-ink';

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Select language (current: ${currentLanguage.name})`}
        title={`Language: ${currentLanguage.name}`}
        className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${btnClasses}`}
      >
        <Globe className="h-3.5 w-3.5 text-brand-orange shrink-0" />
        <span className="uppercase">{compact ? currentLanguage.code : currentLanguage.nativeName}</span>
        <ChevronDown className="h-3 w-3 opacity-70 shrink-0" />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute right-0 mt-2 w-64 rounded-2xl border border-theme-subtle bg-theme-surface text-theme-ink shadow-card z-50 overflow-hidden"
        >
          <div className="px-3.5 py-2.5 border-b border-theme-subtle bg-theme-surface-muted">
            <div className="text-xs font-bold text-theme-ink">Language Preference</div>
            <div className="text-[10px] text-theme-muted mt-0.5 leading-snug">
              Saved across sessions. Names, prices &amp; order IDs are always preserved accurately.
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto py-1">
            {languages.map((lang) => {
              const selected = lang.code === currentLanguage.code;
              const isActive = lang.translationStatus === 'active';
              return (
                <button
                  key={lang.code}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    setLanguage(lang.code);
                    setOpen(false);
                  }}
                  className={`w-full px-3.5 py-2 flex items-center justify-between gap-2 text-left text-xs transition ${
                    selected ? 'bg-theme-accent-soft text-brand-orange font-semibold' : 'hover:bg-theme-surface-muted'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span>{lang.nativeName}</span>
                      <span className="text-[10px] text-theme-muted">({lang.name})</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                        isActive
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-amber-500/15 text-amber-400'
                      }`}
                    >
                      {isActive ? 'Live' : 'Unverified'}
                    </span>
                    {selected && <Check className="h-3.5 w-3.5 text-brand-orange" />}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="px-3.5 py-2.5 border-t border-theme-subtle bg-theme-surface-muted space-y-1.5">
            <label className="flex items-center justify-between gap-2 text-[11px] text-theme-ink cursor-pointer">
              <span>Auto-detect spoken language</span>
              <input
                type="checkbox"
                checked={autoDetectSpokenLanguage}
                onChange={(e) => setAutoDetectSpokenLanguage(e.target.checked)}
              />
            </label>
            <div className="text-[10px] text-theme-muted leading-snug">
              Live = verified text translation. Voice STT/TTS uses your browser&apos;s {currentLanguage.bcp47} support (with fallback if unavailable).
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
