import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

const LANG_STORAGE_KEY = 'twiggy_genie_lang';
const AUTO_DETECT_STORAGE_KEY = 'twiggy_genie_auto_detect_lang';
const MUTE_STORAGE_KEY = 'twiggy_genie_voice_muted';

// Initial 10 target languages required by the Twiggy Genie product spec.
// HONEST STATUS: Marked 'active' (Text Live) ONLY for languages verified live
// against Gemini translation with exact restaurant/dish/price/ID preservation.
// Browser voice (STT/TTS) depends on the user's browser & OS language packs.
export const SUPPORTED_LANGUAGES = [
  { code: 'en', bcp47: 'en-IN', name: 'English', nativeName: 'English', translationStatus: 'active' },
  { code: 'ta', bcp47: 'ta-IN', name: 'Tamil', nativeName: 'தமிழ்', translationStatus: 'active' },
  { code: 'hi', bcp47: 'hi-IN', name: 'Hindi', nativeName: 'हिन्दी', translationStatus: 'active' },
  { code: 'te', bcp47: 'te-IN', name: 'Telugu', nativeName: 'తెలుగు', translationStatus: 'active' },
  { code: 'ml', bcp47: 'ml-IN', name: 'Malayalam', nativeName: 'മലയാളം', translationStatus: 'active' },
  { code: 'kn', bcp47: 'kn-IN', name: 'Kannada', nativeName: 'ಕನ್ನಡ', translationStatus: 'active' },
  { code: 'bn', bcp47: 'bn-IN', name: 'Bengali', nativeName: 'বাংলা', translationStatus: 'active' },
  { code: 'mr', bcp47: 'mr-IN', name: 'Marathi', nativeName: 'मराठी', translationStatus: 'planned' },
  { code: 'gu', bcp47: 'gu-IN', name: 'Gujarati', nativeName: 'ગુજરાતી', translationStatus: 'active' },
  { code: 'pa', bcp47: 'pa-IN', name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', translationStatus: 'planned' },
];

const DEFAULT_LANG = 'en';

function readStoredString(key, fallback) {
  try {
    const val = localStorage.getItem(key);
    return val ?? fallback;
  } catch {
    return fallback;
  }
}

function readStoredBool(key, fallback) {
  try {
    const val = localStorage.getItem(key);
    if (val === 'true') return true;
    if (val === 'false') return false;
  } catch {
    // Ignore storage errors
  }
  return fallback;
}

const LanguageContext = createContext(null);

export function LanguageProvider({ children }) {
  const [languageCode, setLanguageCodeState] = useState(() => {
    const saved = readStoredString(LANG_STORAGE_KEY, DEFAULT_LANG);
    return SUPPORTED_LANGUAGES.some((l) => l.code === saved) ? saved : DEFAULT_LANG;
  });

  const [autoDetectSpokenLanguage, setAutoDetectState] = useState(() =>
    readStoredBool(AUTO_DETECT_STORAGE_KEY, true)
  );

  const [voiceMuted, setVoiceMutedState] = useState(() =>
    readStoredBool(MUTE_STORAGE_KEY, false)
  );

  const setLanguage = useCallback((code) => {
    if (!SUPPORTED_LANGUAGES.some((l) => l.code === code)) return;
    setLanguageCodeState(code);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, code);
      document.documentElement.setAttribute('lang', code);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const setAutoDetectSpokenLanguage = useCallback((enabled) => {
    const boolVal = Boolean(enabled);
    setAutoDetectState(boolVal);
    try {
      localStorage.setItem(AUTO_DETECT_STORAGE_KEY, String(boolVal));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleVoiceMute = useCallback(() => {
    setVoiceMutedState((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(MUTE_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const currentLanguage = useMemo(
    () => SUPPORTED_LANGUAGES.find((l) => l.code === languageCode) || SUPPORTED_LANGUAGES[0],
    [languageCode]
  );

  return (
    <LanguageContext.Provider
      value={{
        languageCode,
        currentLanguage,
        languages: SUPPORTED_LANGUAGES,
        setLanguage,
        autoDetectSpokenLanguage,
        setAutoDetectSpokenLanguage,
        voiceMuted,
        toggleVoiceMute,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
