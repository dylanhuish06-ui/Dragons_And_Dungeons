// Turning speech into text, wherever the app runs:
//  - inside claude.ai (Chromium): the platform's dictation, which hands the page words, never sound
//  - elsewhere: the browser's own speech recognition (Safari on the Mac recognises on the device;
//    Chrome sends audio to Google)
// Both must be started straight from a click.

export type Engine = 'claude' | 'browser';
export interface SpeechHandlers { onFinal: (text: string) => void; onPartial: (text: string) => void; onEnd: (reason: string) => void }

interface DictationNs {
  start: () => Promise<void>; stop: () => Promise<void>;
  onPartial: (h: (e: { text: string }) => void) => () => void;
  onFinal: (h: (e: { text: string }) => void) => () => void;
  onState: (h: (e: { state: string; reason?: string }) => void) => () => void;
}

let dictation: DictationNs | null = null;

/** Call once at start-up so a later click can start dictation without awaiting anything. */
export function prepareSpeech(): void {
  const host = (window as unknown as { claude?: { use: (n: string) => Promise<unknown> } }).claude;
  host?.use?.('dictation').then((d) => { dictation = (d as DictationNs) ?? null; }).catch(() => { dictation = null; });
}

type Recognition = {
  continuous: boolean; interimResults: boolean; lang: string;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null;
  start: () => void; stop: () => void;
};

function browserRecognition(): (new () => Recognition) | null {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function speechAvailable(): Engine | null {
  if (dictation) return 'claude';
  if (browserRecognition()) return 'browser';
  return null;
}

/** Starts listening. MUST be called synchronously from a click. Returns a stop function, or null. */
export function startListening(h: SpeechHandlers): { engine: Engine; stop: () => void } | null {
  if (dictation) {
    const d = dictation;
    const offs = [d.onFinal(({ text }) => h.onFinal(text)), d.onPartial(({ text }) => h.onPartial(text)), d.onState(({ state, reason }) => { if (state === 'idle') { offs.forEach((f) => f()); h.onEnd(reason ?? 'stopped'); } })];
    d.start().catch((e: { code?: string }) => { offs.forEach((f) => f()); h.onEnd(e?.code ?? 'upstream_error'); });
    return { engine: 'claude', stop: () => { void d.stop(); } };
  }
  const SR = browserRecognition();
  if (!SR) return null;
  let active = true;
  let rec: Recognition;
  const boot = () => {
    rec = new SR();
    rec.continuous = true; rec.interimResults = true; rec.lang = navigator.language || 'en-GB';
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) h.onFinal(r[0].transcript.trim()); else interim += r[0].transcript;
      }
      h.onPartial(interim);
    };
    rec.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { active = false; h.onEnd('not_granted'); } };
    // browsers stop after a pause; keep going until the DM presses Stop
    rec.onend = () => { if (active) { try { boot(); } catch { active = false; h.onEnd('upstream_error'); } } else h.onEnd('stopped'); };
    rec.start();
  };
  try { boot(); } catch { return null; }
  return { engine: 'browser', stop: () => { active = false; try { rec.stop(); } catch { /* already stopped */ } } };
}

export function endReasonText(reason: string): string {
  switch (reason) {
    case 'stopped': case 'viewer_stopped': return '';
    case 'hidden': return 'Listening paused because the app was hidden. Press Listen to carry on.';
    case 'time_limit': return 'Listening stops after an hour. Press Listen to carry on.';
    case 'not_granted': return 'Microphone access was refused. Allow it in your browser settings, or upload a transcript instead.';
    case 'dismissed': return 'Press Listen again when you\'re ready.';
    case 'unavailable': return 'Speech-to-text isn\'t available here. Upload a transcript instead.';
    case 'rate_limited': return 'Speech-to-text is busy. Try again in a moment.';
    default: return 'Listening stopped unexpectedly. Press Listen to try again.';
  }
}
