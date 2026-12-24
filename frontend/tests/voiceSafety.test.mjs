import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyVoiceTranscript,
  formatTextForSpeech,
  getAutoDetectFallbackNotice,
  getVoiceStatusMeta,
  looksLikeOrderConfirmation,
  teardownVoiceSession,
} from '../src/utils/voiceSafety.js';

test('food search spoken request is allowed for review and never auto-confirms', () => {
  const res = classifyVoiceTranscript('Find vegetarian food under 500 rupees', {
    hasPendingPreview: false,
  });
  assert.equal(res.isEmpty, false);
  assert.equal(res.hasConfirmationIntent, false);
  assert.equal(res.requiresExplicitVisualConfirm, false);
  assert.equal(res.safetyNotice, null);
});

test('spoken confirmation phrases are flagged and NEVER auto-confirmed', () => {
  for (const phrase of ['yes confirm', 'place my order', 'go ahead and order it', 'approve']) {
    assert.equal(looksLikeOrderConfirmation(phrase), true, phrase);
    const res = classifyVoiceTranscript(phrase, { hasPendingPreview: true });
    assert.equal(res.hasConfirmationIntent, true);
    assert.equal(res.requiresExplicitVisualConfirm, true);
    assert.match(res.safetyNotice || '', /cannot automatically place an order/i);
  }
});

test('ambiguous speech triggers a review notice', () => {
  const res = classifyVoiceTranscript('hmm maybe add dosa wait not sure');
  assert.equal(res.isAmbiguous, true);
  assert.match(res.safetyNotice || '', /ambiguous/i);
});

test('empty transcript is marked empty cleanly', () => {
  const res = classifyVoiceTranscript('   ');
  assert.equal(res.isEmpty, true);
  assert.equal(res.cleaned, '');
});

test('formatTextForSpeech strips markdown while preserving prices, names, and order IDs', () => {
  const input =
    '### Order Ready\n**Dosa Junction 7** — `ORD-ABC123` for ₹435.00\n```json\n{"secret":1}\n```';
  const spoken = formatTextForSpeech(input);
  assert.ok(spoken.includes('Dosa Junction 7'));
  assert.ok(spoken.includes('ORD-ABC123'));
  assert.ok(spoken.includes('435.00 rupees'));
  assert.ok(!spoken.includes('###'));
  assert.ok(!spoken.includes('**'));
  assert.ok(!spoken.includes('secret'));
});

test('voice status defaults to Voice OFF and shows Voice ON — Listening when active', () => {
  const offMeta = getVoiceStatusMeta({ voiceEnabled: false, voiceState: 'idle' });
  assert.equal(offMeta.isOn, false);
  assert.equal(offMeta.isListening, false);
  assert.equal(offMeta.label, 'Voice OFF');

  // Even if a stale state were passed while disabled, OFF wins.
  const forcedOff = getVoiceStatusMeta({ voiceEnabled: false, voiceState: 'listening' });
  assert.equal(forcedOff.label, 'Voice OFF');

  const onListening = getVoiceStatusMeta({ voiceEnabled: true, voiceState: 'listening' });
  assert.equal(onListening.isOn, true);
  assert.equal(onListening.isListening, true);
  assert.equal(onListening.label, 'Voice ON — Listening');
});

test('repeated ON/OFF toggling immediately stops mic, clears handlers, cancels speech, and never auto-restarts', () => {
  let activeRec = null;
  let voiceEnabled = false;
  let abortCount = 0;
  let cancelCount = 0;
  let autoRestartCount = 0;

  const mockSynth = {
    cancel() {
      cancelCount += 1;
    },
  };

  function toggleOn() {
    voiceEnabled = true;
    activeRec = {
      onstart: () => {},
      onresult: () => {},
      onerror: () => {},
      onend: () => {
        // Simulates any automatic restart logic — must NOT run after OFF!
        if (voiceEnabled) autoRestartCount += 1;
      },
      abort() {
        abortCount += 1;
      },
    };
  }

  function toggleOff() {
    voiceEnabled = false;
    const staleRec = activeRec;
    teardownVoiceSession({ recognition: activeRec, synth: mockSynth });
    activeRec = null;
    // Simulate browser firing a delayed onend after abort:
    assert.equal(staleRec.onend, null);
    assert.equal(staleRec.onresult, null);
    assert.equal(staleRec.onerror, null);
  }

  for (let i = 0; i < 5; i += 1) {
    toggleOn();
    assert.equal(getVoiceStatusMeta({ voiceEnabled, voiceState: 'listening' }).label, 'Voice ON — Listening');
    toggleOff();
    assert.equal(getVoiceStatusMeta({ voiceEnabled, voiceState: 'idle' }).label, 'Voice OFF');
  }

  assert.equal(abortCount, 5);
  assert.equal(cancelCount, 5);
  assert.equal(autoRestartCount, 0);
  assert.equal(activeRec, null);
});

test('non-English speech formatting preserves ₹ prices and auto-detect fallback notice is clear', () => {
  const taText = formatTextForSpeech('**Dosa Junction 7** — `ORD-123` ₹450.00', 'ta-IN');
  assert.ok(taText.includes('Dosa Junction 7'));
  assert.ok(taText.includes('ORD-123'));
  assert.ok(taText.includes('₹450.00'));

  const notice = getAutoDetectFallbackNotice({
    autoDetectSpokenLanguage: true,
    currentLanguage: { name: 'Tamil', bcp47: 'ta-IN' },
  });
  assert.match(notice || '', /unavailable in the browser/i);
  assert.match(notice || '', /ta-IN/);
});
