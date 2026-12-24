import { useCallback, useEffect, useRef, useState } from 'react';
import {
  classifyVoiceTranscript,
  formatTextForSpeech,
  teardownVoiceSession,
} from '../utils/voiceSafety.js';

const DEFAULT_VOICE_LANG = 'en-IN';

function getSpeechRecognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function getSpeechSynthesisApi() {
  if (typeof window === 'undefined' || !window.speechSynthesis) return null;
  return window.speechSynthesis;
}

/**
 * Real browser-based English Voice Chat hook (Web Speech API).
 *
 * Guarantees:
 * - NEVER requests microphone permission on mount — only inside `startListening()`.
 * - Keeps text chat completely unaffected when unsupported or denied.
 * - Never auto-places or auto-confirms orders.
 * - Respects global `muted` toggle and cleans up listeners on unmount.
 */
export function useEnglishVoice({
  voiceLang = DEFAULT_VOICE_LANG,
  muted = false,
  hasPendingPreview = false,
  onFinalTranscript,
} = {}) {
  const activeVoiceLang = voiceLang || DEFAULT_VOICE_LANG;
  const recognitionRef = useRef(null);
  const lastSpokenTextRef = useRef('');
  const onFinalRef = useRef(onFinalTranscript);
  const hasPreviewRef = useRef(hasPendingPreview);
  const finalBufferRef = useRef('');
  const voiceEnabledRef = useRef(false); // Voice is OFF by default.
  const activeLangRef = useRef(activeVoiceLang);

  useEffect(() => {
    activeLangRef.current = activeVoiceLang;
  }, [activeVoiceLang]);

  useEffect(() => {
    onFinalRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  useEffect(() => {
    hasPreviewRef.current = hasPendingPreview;
  }, [hasPendingPreview]);

  const sttSupported = Boolean(getSpeechRecognitionCtor());
  const ttsSupported = Boolean(getSpeechSynthesisApi());

  // Voice is OFF by default.
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  // idle | listening | processing | speaking | permission_denied | unsupported | error
  const [voiceState, setVoiceState] = useState('idle');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [finalTranscript, setFinalTranscript] = useState('');
  const [voiceError, setVoiceError] = useState('');
  const [safetyNotice, setSafetyNotice] = useState('');

  const stopSpeaking = useCallback(() => {
    const synth = getSpeechSynthesisApi();
    if (synth) {
      try {
        synth.cancel();
      } catch {
        // Ignore cancel errors in browsers without active queue
      }
    }
    setVoiceState((prev) => (prev === 'speaking' ? 'idle' : prev));
  }, []);

  const stopListening = useCallback(() => {
    const rec = recognitionRef.current;
    if (rec) {
      try {
        rec.stop();
      } catch {
        // Already stopped
      }
      recognitionRef.current = null;
    }
    setInterimTranscript('');
    setVoiceState((prev) => (prev === 'listening' ? 'idle' : prev));
  }, []);

  const stopAll = useCallback(() => {
    teardownVoiceSession({
      recognition: recognitionRef.current,
      synth: getSpeechSynthesisApi(),
    });
    recognitionRef.current = null;
    setInterimTranscript('');
    setVoiceState('idle');
    setVoiceError('');
    setSafetyNotice('');
  }, []);

  const disableVoice = useCallback(() => {
    voiceEnabledRef.current = false;
    setVoiceEnabled(false);
    stopAll();
  }, [stopAll]);

  // Immediately stop speaking if user toggles Mute ON.
  useEffect(() => {
    if (muted) {
      stopSpeaking();
    }
  }, [muted, stopSpeaking]);

  // Clean up on unmount.
  useEffect(() => {
    return () => {
      voiceEnabledRef.current = false;
      teardownVoiceSession({
        recognition: recognitionRef.current,
        synth: getSpeechSynthesisApi(),
      });
      recognitionRef.current = null;
    };
  }, []);

  const speak = useCallback(
    (rawText, { force = false } = {}) => {
      const targetLang = activeLangRef.current || DEFAULT_VOICE_LANG;
      const prepared = formatTextForSpeech(rawText, targetLang);
      if (!prepared) return false;
      lastSpokenTextRef.current = prepared;

      if (!voiceEnabledRef.current && !force) return false;
      if (muted && !force) return false;
      const synth = getSpeechSynthesisApi();
      if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
        if (force) {
          setVoiceError('Text-to-speech is not supported in this browser. Read replies in chat.');
        }
        return false;
      }

      try {
        synth.cancel();
        const utterance = new SpeechSynthesisUtterance(prepared);
        utterance.lang = targetLang;
        utterance.rate = 1.0;
        utterance.pitch = 1.0;

        const voices = synth.getVoices ? synth.getVoices() : [];
        const langPrefix = targetLang.split('-')[0].toLowerCase();
        const matchedVoice =
          voices.find((v) => v.lang && v.lang.toLowerCase() === targetLang.toLowerCase()) ||
          voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(langPrefix));
        if (matchedVoice) {
          utterance.voice = matchedVoice;
        } else if (voices.length > 0 && langPrefix !== 'en') {
          setVoiceError(
            `No browser spoken voice found for ${targetLang}. Translated text replies remain active.`
          );
        }

        utterance.onstart = () => {
          if (!voiceEnabledRef.current && !force) {
            try {
              synth.cancel();
            } catch {
              // Ignore
            }
            return;
          }
          setVoiceError('');
          setVoiceState('speaking');
        };
        utterance.onend = () => {
          setVoiceState((prev) => (prev === 'speaking' ? 'idle' : prev));
        };
        utterance.onerror = () => {
          setVoiceState((prev) => (prev === 'speaking' ? 'idle' : prev));
        };

        synth.speak(utterance);
        return true;
      } catch {
        setVoiceState('idle');
        return false;
      }
    },
    [muted]
  );

  const replay = useCallback(() => {
    if (!lastSpokenTextRef.current) {
      setVoiceError('No Genie reply available to replay yet.');
      return false;
    }
    return speak(lastSpokenTextRef.current, { force: true });
  }, [speak]);

  const startListening = useCallback(() => {
    // Only triggered by an explicit user tap on Voice ON or the Microphone button.
    voiceEnabledRef.current = true;
    setVoiceEnabled(true);
    setVoiceError('');
    setSafetyNotice('');
    setInterimTranscript('');
    finalBufferRef.current = '';

    // Interrupt any active speech so Genie never hears itself.
    stopSpeaking();

    const SpeechRecognitionCtor = getSpeechRecognitionCtor();
    if (!SpeechRecognitionCtor) {
      setVoiceState('unsupported');
      setVoiceError(
        'Voice input is not supported in this browser (try Chrome or Edge). Text chat remains available.'
      );
      return;
    }

    if (recognitionRef.current) {
      stopListening();
      return;
    }

    try {
      const rec = new SpeechRecognitionCtor();
      rec.lang = activeLangRef.current || DEFAULT_VOICE_LANG;
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        if (!voiceEnabledRef.current) {
          teardownVoiceSession({ recognition: rec });
          return;
        }
        setVoiceState('listening');
        setVoiceError('');
      };

      rec.onresult = (event) => {
        if (!voiceEnabledRef.current) return;
        let interim = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const chunk = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalText += `${chunk} `;
          } else {
            interim += chunk;
          }
        }
        setInterimTranscript(interim.trim());
        if (finalText.trim()) {
          const merged = `${finalBufferRef.current} ${finalText}`.trim();
          finalBufferRef.current = merged;
          setFinalTranscript(merged);
          const check = classifyVoiceTranscript(merged, {
            hasPendingPreview: hasPreviewRef.current,
          });
          setSafetyNotice(check.safetyNotice || '');
          if (onFinalRef.current) {
            onFinalRef.current(merged, check);
          }
        }
      };

      rec.onerror = (event) => {
        recognitionRef.current = null;
        setInterimTranscript('');
        if (!voiceEnabledRef.current) return;
        const err = event?.error || 'unknown';
        if (err === 'not-allowed' || err === 'service-not-allowed') {
          setVoiceState('permission_denied');
          setVoiceError(
            'Microphone permission was denied. Allow microphone access in your browser settings or keep using text chat.'
          );
        } else if (err === 'no-speech') {
          setVoiceState('idle');
          setVoiceError('No speech detected. Tap the microphone and try again, or type your message.');
        } else if (err === 'audio-capture') {
          setVoiceState('error');
          setVoiceError('No working microphone was detected. You can continue with text chat.');
        } else if (err === 'aborted') {
          setVoiceState('idle');
        } else {
          setVoiceState('error');
          setVoiceError(`Voice recognition error (${err}). Text chat remains available.`);
        }
      };

      rec.onend = () => {
        recognitionRef.current = null;
        setInterimTranscript('');
        if (!voiceEnabledRef.current) {
          setVoiceState('idle');
          return;
        }
        setVoiceState((prev) => (prev === 'listening' ? 'idle' : prev));
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      recognitionRef.current = null;
      setVoiceState('error');
      setVoiceError('Could not start microphone input. Text chat remains available.');
    }
  }, [stopListening, stopSpeaking]);

  const enableVoice = useCallback(() => {
    startListening();
  }, [startListening]);

  const toggleVoice = useCallback(() => {
    if (voiceEnabledRef.current) {
      disableVoice();
      return false;
    }
    enableVoice();
    return true;
  }, [disableVoice, enableVoice]);

  const clearTranscript = useCallback(() => {
    finalBufferRef.current = '';
    setInterimTranscript('');
    setFinalTranscript('');
    setSafetyNotice('');
    setVoiceError('');
  }, []);

  return {
    voiceEnabled,
    voiceState,
    setVoiceState,
    voiceLang: activeVoiceLang,
    sttSupported,
    ttsSupported,
    interimTranscript,
    finalTranscript,
    voiceError,
    safetyNotice,
    hasReplayableReply: Boolean(lastSpokenTextRef.current),
    enableVoice,
    disableVoice,
    toggleVoice,
    startListening,
    stopListening,
    stopSpeaking,
    stopAll,
    speak,
    replay,
    clearTranscript,
  };
}
