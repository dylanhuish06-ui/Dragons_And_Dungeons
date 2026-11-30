// Live session listening: transcript, encounter detection and battle-map suggestions.
// Lives outside React so listening carries on while the DM moves between tabs.
import { create } from 'zustand';
import { generateMap, specFromText, type Generated, type MapSpec } from '../map-maker/generate';
import { judgeLiveWithClaude, encountersFromTranscript, claudeAvailable } from '../map-maker/aiDesign';
import { detect, parseTranscript } from './detect';
import { startListening, endReasonText, type Engine } from './speech';
import { uid } from '../data/db';

export interface Line { at: number; text: string }
export interface Suggestion {
  id: string; at: number; title: string; quote: string; setting: string;
  creatures: { name: string; count: number }[];
  spec: MapSpec; gen: Generated; source: 'heard' | 'claude' | 'transcript' | 'manual'; refining: boolean;
}

interface Ctx { context: string; houseStyle: string }

interface LiveState {
  listening: boolean; engine: Engine | null; partial: string; lines: Line[]; suggestions: Suggestion[];
  note: string; lastSuggestAt: number; busy: boolean;
  ctx: Ctx;
  setCtx: (c: Ctx) => void;
  start: () => void; stop: () => void;
  hear: (text: string) => void;
  suggestNow: (manual?: boolean) => void;
  importTranscript: (raw: string, useClaude: boolean) => Promise<number>;
  dismiss: (id: string) => void;
  clear: () => void;
}

let stopFn: (() => void) | null = null;
const COOLDOWN = 90_000;
const WINDOW_MS = 120_000;

const recentText = (lines: Line[], ms = WINDOW_MS) => { const now = Date.now(); return lines.filter((l) => now - l.at < ms).map((l) => l.text).join(' '); };

function makeSuggestion(text: string, source: Suggestion['source'], creatures = detect(text).creatures, title?: string, spec?: MapSpec, quote?: string): Suggestion {
  const s = spec ?? specFromText(text);
  const name = title ?? (creatures.length ? `${creatures.map((c) => c.name).join(' and ')} fight` : s.title.slice(0, 50));
  const finalSpec = { ...s, title: name };
  return { id: uid(), at: Date.now(), title: name, quote: quote ?? text.slice(-160), setting: '', creatures, spec: finalSpec, gen: generateMap({ ...finalSpec, seed: Math.floor(Math.random() * 1e9) }), source, refining: false };
}

export const useLive = create<LiveState>((set, get) => ({
  listening: false, engine: null, partial: '', lines: [], suggestions: [], note: '', lastSuggestAt: 0, busy: false,
  ctx: { context: '', houseStyle: '' },
  setCtx: (ctx) => set({ ctx }),

  start: () => {
    if (get().listening) return;
    const h = startListening({
      onFinal: (t) => get().hear(t),
      onPartial: (partial) => set({ partial }),
      onEnd: (reason) => { stopFn = null; set({ listening: false, partial: '', note: endReasonText(reason) }); },
    });
    if (!h) { set({ note: 'Speech-to-text isn\'t available in this browser. Use Chrome or Safari, or upload a transcript.' }); return; }
    stopFn = h.stop;
    set({ listening: true, engine: h.engine, note: '' });
  },
  stop: () => { stopFn?.(); stopFn = null; set({ listening: false, partial: '' }); },

  hear: (text) => {
    const t = text.trim();
    if (!t) return;
    const lines = [...get().lines, { at: Date.now(), text: t }].slice(-600);
    set({ lines });
    const window = recentText(lines);
    const d = detect(window);
    if (d.score >= 4 && Date.now() - get().lastSuggestAt > COOLDOWN) get().suggestNow(false);
  },

  suggestNow: (manual = true) => {
    const window = recentText(get().lines) || get().lines.slice(-20).map((l) => l.text).join(' ');
    if (!window.trim()) { set({ note: 'Nothing heard yet. Start listening, or upload a transcript.' }); return; }
    const sug = makeSuggestion(window, manual ? 'manual' : 'heard');
    sug.refining = true;
    set({ suggestions: [sug, ...get().suggestions].slice(0, 12), lastSuggestAt: Date.now() });
    // let Claude judge and design, if it's available
    const { context, houseStyle } = get().ctx;
    judgeLiveWithClaude(window, context, houseStyle)
      .then((v) => {
        const list = get().suggestions;
        if (!v) { set({ suggestions: list.map((s) => (s.id === sug.id ? { ...s, refining: false } : s)) }); return; }
        if (!v.encounter && !manual && detect(window).score < 6) { set({ suggestions: list.filter((s) => s.id !== sug.id) }); return; }
        const better = makeSuggestion(window, 'claude', v.creatures.length ? v.creatures : sug.creatures, v.title || sug.title, v.spec, sug.quote);
        better.setting = v.setting; better.id = sug.id;
        set({ suggestions: list.map((s) => (s.id === sug.id ? better : s)) });
      })
      .catch(() => set({ suggestions: get().suggestions.map((s) => (s.id === sug.id ? { ...s, refining: false } : s)) }));
  },

  importTranscript: async (raw, useClaude) => {
    const lines = parseTranscript(raw);
    if (!lines.length) return 0;
    const base = Date.now() - lines.length * 4000;
    set({ lines: [...get().lines, ...lines.map((text, i) => ({ at: base + i * 4000, text }))].slice(-600), busy: true });
    const found: Suggestion[] = [];
    try {
      if (useClaude && (await claudeAvailable())) {
        const { context, houseStyle } = get().ctx;
        for (const v of await encountersFromTranscript(lines.join('\n'), context, houseStyle)) found.push(makeSuggestion(v.setting || v.title, 'transcript', v.creatures, v.title, v.spec, v.quote));
      } else {
        let last = -999;
        for (let i = 0; i < lines.length; i++) {
          const win = lines.slice(Math.max(0, i - 12), i + 1).join(' ');
          if (i - last > 25 && detect(win).score >= 4) { found.push(makeSuggestion(win, 'transcript')); last = i; }
        }
      }
    } finally { set({ busy: false }); }
    set({ suggestions: [...found.reverse(), ...get().suggestions].slice(0, 16) });
    return found.length;
  },

  dismiss: (id) => set({ suggestions: get().suggestions.filter((s) => s.id !== id) }),
  clear: () => set({ lines: [], suggestions: [], partial: '', note: '' }),
}));
