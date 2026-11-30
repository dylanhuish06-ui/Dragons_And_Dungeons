import { useEffect, useMemo, useRef, useState } from 'react';
import type { Snapshot } from '../data/campaignData';
import { create } from '../data/db';
import { Btn, saveFile } from '../shared/ui';
import { Markdown } from '../shared/Markdown';
import { Icon } from '../shared/icons';
import { getSample, sampleErrorText, type SampleFn } from '../shared/claude';
import { campaignBrief, prepPrompt, PREP_KINDS, type PrepKind } from './brief';
import { showHandout } from '../tv/tv';
import { useApp } from '../store';

async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}

export function ClaudePrep({ snap }: { snap: Snapshot }) {
  const campaign = snap.campaigns[0];
  const [kind, setKind] = useState<PrepKind>('plan');
  const [extra, setExtra] = useState('');
  const [answer, setAnswer] = useState('');
  const [status, setStatus] = useState<'idle' | 'thinking' | 'writing'>('idle');
  const [err, setErr] = useState('');
  const [sample, setSample] = useState<SampleFn | null | undefined>(undefined);
  const ctl = useRef<AbortController | null>(null);
  const { notify, openSection } = useApp();
  useEffect(() => { let live = true; getSample().then((f) => live && setSample(() => f)); return () => { live = false; }; }, []);

  const prompt = useMemo(() => prepPrompt(kind, campaignBrief(snap), extra), [kind, snap, extra]);
  const label = PREP_KINDS.find((k) => k.key === kind)!;

  const ask = async () => {
    if (!sample) return;
    ctl.current?.abort();
    const c = new AbortController(); ctl.current = c;
    setAnswer(''); setErr(''); setStatus('thinking');
    try {
      const r = await sample(prompt, { signal: c.signal, cache: false, onText: ({ text }) => { setStatus('writing'); setAnswer(text); } });
      setAnswer(r.text);
      if (r.truncated) setErr('The answer was cut short. Ask for less at once, or add "keep it brief".');
    } catch (e) {
      const partial = (e as { text?: string }).text;
      if (partial) setAnswer(partial);
      setErr(sampleErrorText(e));
    } finally { setStatus('idle'); }
  };

  const saveNote = async () => {
    const title = kind === 'plan' ? `Session ${campaign.currentSessionNumber} plan` : kind === 'recap' ? `Recap before session ${campaign.currentSessionNumber}` : kind === 'npcs' ? `NPC voices for session ${campaign.currentSessionNumber}` : (extra.trim().slice(0, 60) || 'Claude notes');
    const n = await create('notes', { campaignId: campaign.id, title, body: answer });
    notify('Saved to Notes');
    openSection('notes', n.id);
  };

  return (
    <section className="card claude-prep">
      <h2>Prep with Claude</h2>
      <div className="prep-kinds">
        {PREP_KINDS.map((k) => <button key={k.key} className={kind === k.key ? 'active' : ''} onClick={() => setKind(k.key)} data-tip={k.hint}>{k.label}</button>)}
      </div>
      <p className="small muted">{label.hint} Claude reads your party, quests, NPCs, places and recent sessions.</p>
      <textarea rows={2} value={extra} onChange={(e) => setExtra(e.target.value)}
        placeholder={kind === 'custom' ? 'What do you need? e.g. "A riddle for the crypt door that hints at Gragg\'s debt"' : 'Anything to steer it? e.g. "They\'ll reach the goblin cave; keep it to 3 hours"'} />
      <div className="row wrap">
        {sample && status === 'idle' && <Btn kind="primary" onClick={ask} disabled={kind === 'custom' && !extra.trim()}>Ask Claude</Btn>}
        {status !== 'idle' && <Btn onClick={() => ctl.current?.abort()}>Stop</Btn>}
        <Btn onClick={async () => notify((await copyText(prompt)) ? 'Copied. Paste it into a Claude chat.' : 'Copy was blocked. Use Download instead.')} title="Copies the request and your campaign brief"><Icon name="note" size={16} /> Copy for Claude</Btn>
        <Btn kind="ghost" onClick={() => saveFile(`${campaign.name.replace(/[^\w-]+/g, '_')}-brief.md`, prompt, 'text/markdown').catch(() => undefined)}>Download brief</Btn>
      </div>
      {sample === null && <p className="small muted">To get answers right here, open the app from claude.ai. Otherwise, copy the request into any Claude chat; it carries your whole campaign brief.</p>}
      {status === 'thinking' && <p className="thinking">Claude is reading your campaign…</p>}
      {err && <p className="error-box">{err}</p>}
      {answer && (
        <div className="claude-answer">
          <Markdown text={answer} />
          {status === 'idle' && (
            <div className="row wrap">
              <Btn kind="primary" onClick={saveNote}>Save to Notes</Btn>
              {kind === 'recap' && <Btn onClick={async () => { await showHandout(campaign.id, 'Previously…', answer.replace(/^#+\s*/gm, '').replace(/\*\*/g, '')); notify('Shown on the player screen'); }}><Icon name="tv" size={16} /> Show players</Btn>}
              <Btn onClick={async () => notify((await copyText(answer)) ? 'Copied' : 'Copy was blocked')}>Copy</Btn>
              {sample && <Btn kind="ghost" onClick={ask}>Try again</Btn>}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
