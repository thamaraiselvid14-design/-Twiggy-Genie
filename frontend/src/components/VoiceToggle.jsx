import React from 'react';
import { Mic, MicOff } from 'lucide-react';
import { getVoiceStatusMeta } from '../utils/voiceSafety.js';

/**
 * Visible Voice ON/OFF toggle matching the dark theme with orange and purple accents.
 *
 * - Default state is always OFF (`voiceEnabled === false`).
 * - Clearly displays "Voice ON — Listening" or "Voice OFF" (and active sub-states).
 */
export default function VoiceToggle({
  voiceEnabled = false,
  voiceState = 'idle',
  isBusy = false,
  onToggle,
  compact = false,
}) {
  const meta = getVoiceStatusMeta({ voiceEnabled, voiceState, isBusy });

  return (
    <button
      type="button"
      role="switch"
      aria-checked={meta.isOn}
      aria-label={meta.label}
      onClick={onToggle}
      title={
        meta.isOn
          ? 'Switch Voice OFF (stops microphone, recognition, and speech immediately)'
          : 'Switch Voice ON to start English voice listening'
      }
      className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition select-none shrink-0 ${
        meta.isOn
          ? meta.isListening
            ? 'border-brand-orange/70 bg-gradient-to-r from-brand-orange/25 to-ai-purple/25 text-white shadow-[0_0_16px_rgba(255,107,26,0.28)]'
            : 'border-ai-border bg-ai-purple/15 text-ai-glow'
          : 'border-theme-subtle bg-theme-surface hover:border-ai-border/70 text-theme-muted hover:text-theme-ink'
      }`}
    >
      {/* Visual switch track */}
      <span
        aria-hidden="true"
        className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
          meta.isOn ? 'bg-brand-orange' : 'bg-white/15'
        }`}
      >
        <span
          className={`inline-block h-3 w-3 transform rounded-full bg-white shadow-sm transition-transform ${
            meta.isOn ? 'translate-x-3.5' : 'translate-x-0.5'
          }`}
        />
      </span>

      {meta.isOn ? (
        <Mic
          className={`h-3.5 w-3.5 ${
            meta.isListening ? 'text-brand-orange animate-pulse' : 'text-ai-glow'
          }`}
        />
      ) : (
        <MicOff className="h-3.5 w-3.5 text-theme-muted" />
      )}

      <span className={compact ? 'whitespace-nowrap' : 'whitespace-nowrap'}>
        {meta.label}
      </span>
    </button>
  );
}