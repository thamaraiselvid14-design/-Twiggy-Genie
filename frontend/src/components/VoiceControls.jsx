import React from 'react';
import {
  Mic,
  MicOff,
  Square,
  RotateCcw,
  Volume2,
  VolumeX,
  Hand,
  MessageSquare,
  AudioLines,
  AlertTriangle,
  ShieldAlert,
  Send,
  X,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext.jsx';
import { getAutoDetectFallbackNotice, getVoiceStatusMeta } from '../utils/voiceSafety.js';
import VoiceToggle from './VoiceToggle.jsx';

/**
 * Real English Voice Chat Controls (Voice Chat Phase — Web Speech API `en-IN`).
 *
 * - Asks for microphone permission ONLY when the user taps the Microphone button.
 * - Shows live interim transcription and editable/reviewable final transcript.
 * - Keeps Stop, Replay, Interrupt, and Mute controls always accessible.
 * - NEVER auto-places orders: spoken confirmation phrases show a safety notice
 *   and require explicit user review/click.
 * - Text chat stays fully usable if unsupported or mic permission is denied.
 */
export default function VoiceControls({
  mode,
  onModeChange,
  voice,
  isBusy = false,
  onSendTranscript,
  hasPendingPreview = false,
}) {
  const { voiceMuted, toggleVoiceMute, currentLanguage, autoDetectSpokenLanguage } = useLanguage();

  const {
    voiceEnabled,
    voiceState,
    voiceLang,
    sttSupported,
    interimTranscript,
    finalTranscript,
    voiceError,
    safetyNotice,
    hasReplayableReply,
    enableVoice,
    disableVoice,
    startListening,
    stopAll,
    stopSpeaking,
    replay,
    clearTranscript,
  } = voice;

  const effectiveState = isBusy && voiceState === 'idle' ? 'processing' : voiceState;
  const statusMeta = getVoiceStatusMeta({ voiceEnabled, voiceState, isBusy });

  const stateBadge = !voiceEnabled
    ? { label: statusMeta.label, dot: 'bg-theme-muted/60' }
    : {
        idle: { label: statusMeta.label, dot: 'bg-emerald-500' },
        listening: { label: statusMeta.label, dot: 'bg-brand-orange animate-pulse' },
        processing: { label: statusMeta.label, dot: 'bg-ai-purple animate-pulse' },
        speaking: { label: statusMeta.label, dot: 'bg-sky-400 animate-pulse' },
        permission_denied: { label: statusMeta.label, dot: 'bg-red-500' },
        unsupported: { label: statusMeta.label, dot: 'bg-amber-500' },
        error: { label: statusMeta.label, dot: 'bg-red-500' },
      }[effectiveState] || { label: statusMeta.label, dot: 'bg-emerald-500' };

  const showWaveform = voiceEnabled && (effectiveState === 'listening' || effectiveState === 'speaking');
  const liveText = interimTranscript || finalTranscript;
  const autoDetectNotice =
    voiceEnabled && autoDetectSpokenLanguage
      ? getAutoDetectFallbackNotice({ autoDetectSpokenLanguage, currentLanguage })
      : null;

  const handleToggleVoice = () => {
    if (voiceEnabled) {
      disableVoice();
      onModeChange('text');
    } else {
      onModeChange('voice');
      enableVoice();
    }
  };

  return (
    <div className="space-y-2">
      {/* Compact Voice Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-2xl border border-theme-subtle bg-theme-surface-muted text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          {/* Voice / Text Switcher */}
          <div className="inline-flex rounded-xl border border-theme-subtle bg-theme-surface p-0.5">
            <button
              type="button"
              onClick={() => {
                disableVoice();
                onModeChange('text');
              }}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                mode === 'text'
                  ? 'bg-brand-orange text-white shadow-sm'
                  : 'text-theme-muted hover:text-theme-ink'
              }`}
            >
              <MessageSquare className="h-3 w-3" /> Text
            </button>
            <button
              type="button"
              onClick={() => {
                onModeChange('voice');
                if (!voiceEnabled) enableVoice();
              }}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                mode === 'voice'
                  ? 'bg-brand-orange text-white shadow-sm'
                  : 'text-theme-muted hover:text-theme-ink'
              }`}
            >
              <AudioLines className="h-3 w-3" /> Voice
            </button>
          </div>

          {/* Live State Indicator */}
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-theme-secondary">
            <span className={`h-2 w-2 rounded-full ${stateBadge.dot}`} />
            {stateBadge.label}
          </span>

          {/* Active Voice Language Badge */}
          <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-ai-border bg-ai-purple/10 text-[10px] font-semibold text-ai-glow">
            {currentLanguage?.nativeName || 'English'} ({voiceLang})
          </span>
        </div>

        {/* Controls: Voice ON/OFF Toggle, Mic, Stop, Replay, Interrupt, Mute */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <VoiceToggle
            voiceEnabled={voiceEnabled}
            voiceState={voiceState}
            isBusy={isBusy}
            onToggle={handleToggleVoice}
          />

          <button
            type="button"
            onClick={() => {
              onModeChange('voice');
              startListening();
            }}
            title={
              effectiveState === 'listening'
                ? 'Stop listening'
                : 'Tap to allow microphone & speak in English'
            }
            aria-label={effectiveState === 'listening' ? 'Stop listening' : 'Start microphone'}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
              effectiveState === 'listening'
                ? 'bg-red-600 text-white'
                : 'bg-brand-orange hover:bg-[#e85c10] text-white'
            }`}
          >
            {effectiveState === 'listening' ? (
              <MicOff className="h-3.5 w-3.5" />
            ) : (
              <Mic className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">
              {effectiveState === 'listening' ? 'Stop Mic' : 'Speak'}
            </span>
          </button>

          <button
            type="button"
            onClick={stopAll}
            disabled={effectiveState === 'idle'}
            title="Stop listening and speaking"
            aria-label="Stop"
            className="p-1.5 rounded-lg border border-theme-subtle bg-theme-surface hover:bg-theme-surface-muted disabled:opacity-40 text-theme-ink transition"
          >
            <Square className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={replay}
            disabled={!hasReplayableReply}
            title="Replay last Genie response"
            aria-label="Replay response"
            className="p-1.5 rounded-lg border border-theme-subtle bg-theme-surface hover:bg-theme-surface-muted disabled:opacity-40 text-theme-ink transition"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={stopSpeaking}
            disabled={effectiveState !== 'speaking'}
            title="Interrupt Genie speaking"
            aria-label="Interrupt"
            className="p-1.5 rounded-lg border border-theme-subtle bg-theme-surface hover:bg-theme-surface-muted disabled:opacity-40 text-theme-ink transition"
          >
            <Hand className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={toggleVoiceMute}
            title={voiceMuted ? 'Unmute spoken replies' : 'Mute spoken replies'}
            aria-label={voiceMuted ? 'Unmute' : 'Mute'}
            className={`p-1.5 rounded-lg border transition ${
              voiceMuted
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-theme-subtle bg-theme-surface hover:bg-theme-surface-muted text-theme-ink'
            }`}
          >
            {voiceMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Live Waveform & Reviewable Transcription Panel */}
      {(showWaveform || liveText || mode === 'voice') && (
        <div className="rounded-xl border border-ai-border bg-theme-surface px-3.5 py-2.5 text-xs flex flex-wrap items-center gap-3 shadow-ai-glow">
          {showWaveform && (
            <div className="flex items-center gap-[3px] h-6 shrink-0" aria-hidden="true">
              {[0, 0.14, 0.28, 0.1, 0.22, 0.34, 0.18].map((delay, i) => (
                <span
                  key={i}
                  className="ai-wave-bar h-full"
                  style={{ animationDelay: `${delay}s` }}
                />
              ))}
            </div>
          )}

          <div className="flex-1 min-w-[180px] space-y-0.5">
            <div className="text-theme-ink font-medium leading-snug">
              {interimTranscript ? (
                <span className="italic text-theme-secondary">“{interimTranscript}”</span>
              ) : finalTranscript ? (
                <span>“{finalTranscript}”</span>
              ) : !sttSupported ? (
                <span className="text-amber-800">
                  Browser speech recognition is unavailable — please use text chat below.
                </span>
              ) : (
                <span className="text-theme-muted">
                  Tap <strong>Speak</strong> and say your request in {currentLanguage?.name || 'English'} (or type below).
                </span>
              )}
            </div>
            {hasPendingPreview && (
              <div className="text-[10px] text-amber-800 font-medium">
                Pending order preview active — voice never places an order automatically.
              </div>
            )}
          </div>

          {finalTranscript && !interimTranscript && (
            <div className="flex items-center gap-1.5 shrink-0">
              {onSendTranscript && !hasPendingPreview && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    onSendTranscript(finalTranscript);
                    clearTranscript();
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-brand-orange hover:bg-[#e85c10] disabled:opacity-50 text-white px-2.5 py-1 text-[11px] font-semibold"
                >
                  <Send className="h-3 w-3" /> Send
                </button>
              )}
              <button
                type="button"
                onClick={clearTranscript}
                title="Clear transcript"
                className="p-1 rounded-lg border border-theme-subtle hover:bg-theme-surface-muted text-theme-muted"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Language auto-detect fallback notice */}
      {autoDetectNotice && (
        <div className="rounded-xl border border-ai-border bg-ai-purple/10 px-3 py-2 text-[11px] text-ai-glow">
          {autoDetectNotice}
        </div>
      )}

      {/* Safety Notice (never auto-confirm orders from voice) */}
      {safetyNotice && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 flex items-start gap-2">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0 mt-0.5 text-brand-orange" />
          <span>{safetyNotice}</span>
        </div>
      )}

      {/* Graceful Error / Permission Denied Notice (text chat stays usable) */}
      {voiceError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700 flex items-start gap-2">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          <span className="flex-1">{voiceError}</span>
          <button
            type="button"
            onClick={clearTranscript}
            className="underline font-semibold shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
