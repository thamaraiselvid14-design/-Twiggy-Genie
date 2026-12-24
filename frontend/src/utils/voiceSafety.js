/**
 * Pure English voice-chat safety & formatting helpers (Voice Chat Phase).
 *
 * Keeps voice input strictly under Twiggy Genie's order-confirmation guardrails:
 * - Voice input NEVER automatically places an order or bypasses explicit confirmation.
 * - Text-to-speech formatting strips markdown symbols while preserving exact
 *   restaurant names, dish names, prices, currency (₹), and order IDs.
 */

const CONFIRM_INTENT_RE =
  /\b(yes|confirm|confirmed|place\s+(?:the\s+|my\s+)?order|go\s+ahead|approve|order\s+it|buy\s+it|proceed|pay\s+now|checkout)\b/i;

const AMBIGUOUS_RE = /\b(maybe|uh+|um+|hmm+|not\s+sure|wait|hold\s+on|actually|instead|cancel)\b/i;

/**
 * Return true if a spoken transcript sounds like it may confirm or place an order.
 * Any such transcript MUST require explicit visual review and button/text confirmation.
 */
export function looksLikeOrderConfirmation(transcript) {
  if (!transcript || typeof transcript !== 'string') return false;
  return CONFIRM_INTENT_RE.test(transcript.trim());
}

/**
 * Classify a spoken English transcript for safe UI handling.
 * Never returns `auto_confirm: true` — voice alone never authorizes `place_order`.
 */
export function classifyVoiceTranscript(transcript, { hasPendingPreview = false } = {}) {
  const cleaned = typeof transcript === 'string' ? transcript.trim() : '';
  if (!cleaned) {
    return {
      cleaned: '',
      isEmpty: true,
      hasConfirmationIntent: false,
      isAmbiguous: false,
      requiresExplicitVisualConfirm: false,
      safetyNotice: null,
    };
  }

  const hasConfirmationIntent = looksLikeOrderConfirmation(cleaned);
  const isAmbiguous = AMBIGUOUS_RE.test(cleaned);
  const requiresExplicitVisualConfirm = hasConfirmationIntent || hasPendingPreview;

  let safetyNotice = null;
  if (hasConfirmationIntent && hasPendingPreview) {
    safetyNotice =
      'Voice input cannot automatically place an order. Please review the preview total and click Confirm & Place Order (or review and send your explicit confirmation).';
  } else if (hasConfirmationIntent) {
    safetyNotice =
      'Spoken confirmation phrases are never executed automatically. Review your transcript before sending.';
  } else if (isAmbiguous) {
    safetyNotice =
      'That sounded ambiguous — please check the transcript before sending.';
  }

  return {
    cleaned,
    isEmpty: false,
    hasConfirmationIntent,
    isAmbiguous,
    requiresExplicitVisualConfirm,
    safetyNotice,
  };
}

/**
 * Prepare a Genie text response for browser Text-to-Speech in the selected language.
 * Strips markdown punctuation while keeping names, prices (₹), and IDs verbatim.
 */
export function formatTextForSpeech(rawText, voiceLang = 'en-IN') {
  if (!rawText || typeof rawText !== 'string') return '';
  const isEnglish = String(voiceLang || 'en-IN').toLowerCase().startsWith('en');
  let out = rawText
    .replace(/```[\s\S]*?```/g, ' ') // omit raw code/JSON blocks
    .replace(/`([^`]+)`/g, '$1') // unwrap inline code while preserving IDs
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#+\s*/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'); // keep link label only
  if (isEnglish) {
    out = out.replace(/₹\s*(\d+(?:\.\d{1,2})?)/g, '$1 rupees');
  }
  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Return consistent display metadata for the Voice ON/OFF toggle and status badge.
 * Voice is OFF by default (`voiceEnabled === false`).
 */
export function getVoiceStatusMeta({ voiceEnabled = false, voiceState = 'idle', isBusy = false } = {}) {
  if (!voiceEnabled) {
    return {
      isOn: false,
      isListening: false,
      label: 'Voice OFF',
      shortLabel: 'Voice OFF',
    };
  }
  const effectiveState = isBusy && voiceState === 'idle' ? 'processing' : voiceState;
  const labels = {
    listening: 'Voice ON — Listening',
    processing: 'Voice ON — Processing…',
    speaking: 'Voice ON — Speaking…',
    permission_denied: 'Voice ON — Mic blocked',
    unsupported: 'Voice ON — Unsupported',
    error: 'Voice ON — Error',
    idle: 'Voice ON — Ready',
  };
  return {
    isOn: true,
    isListening: effectiveState === 'listening',
    label: labels[effectiveState] || 'Voice ON — Ready',
    shortLabel: effectiveState === 'listening' ? 'Voice ON — Listening' : 'Voice ON',
  };
}

/**
 * Immediately tear down active SpeechRecognition and SpeechSynthesis when Voice is switched OFF.
 * Clears event handlers before aborting so delayed `onend`/`onerror` events cannot restart the mic.
 */
export function teardownVoiceSession({ recognition, synth } = {}) {
  let aborted = false;
  let speechCancelled = false;

  if (recognition) {
    try {
      recognition.onstart = null;
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      if (typeof recognition.abort === 'function') {
        recognition.abort();
        aborted = true;
      } else if (typeof recognition.stop === 'function') {
        recognition.stop();
        aborted = true;
      }
    } catch {
      // Ignore browser errors if recognition was already inactive
    }
  }

  if (synth && typeof synth.cancel === 'function') {
    try {
      synth.cancel();
      speechCancelled = true;
    } catch {
      // Ignore cancel errors in browsers without active queue
    }
  }

  return { aborted, speechCancelled };
}

/**
 * Browser Web Speech API requires an explicit locale; return a clear fallback
 * message when automatic spoken-language detection is unsupported.
 */
export function getAutoDetectFallbackNotice({ autoDetectSpokenLanguage, currentLanguage } = {}) {
  if (!autoDetectSpokenLanguage || !currentLanguage) return null;
  return `Automatic spoken-language detection is unavailable in the browser — using ${currentLanguage.name} (${currentLanguage.bcp47}). Switch language anytime from the selector.`;
}
