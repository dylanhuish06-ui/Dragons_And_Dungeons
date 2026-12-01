import { useEffect, useMemo, useRef, useState } from 'react';
import type { Snapshot } from '../data/campaignData';
import { create } from '../data/db';
import { Btn, saveFile } from '../shared/ui';
import { Markdown } from '../shared/Markdown';
import { Icon } from '../shared/icons';
import { getSample, sampleErrorText, type SampleFn } from '../shared/claude';
import { campaignBrief, prepPrompt, PREP_KINDS, type PrepKind } from './brief';
import { excerptBlock, gatherExcerpts, pagesToRead, type PageExcerpt } from './sourcePages';
import { useBooks } from '../sources/SourcesView';
import { showSource } from '../sources/SourceViewer';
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

export function SessionNotes({ snap }: { snap: Snapshot }) {
  const campaign = snap.campaigns[0];
  const [kind, setKind] = useState<PrepKind>('notes');
  const books = useBooks(campaign.id);
  const [excerpts, setExcerpts] = useState<PageExcerpt[]>([]);
  const [reading, setReading] = useState(false);
  const [extra, setExtra] = useState('');
  const [answer, setAnswer] = useState('');
  const [status, setStatus] = useState<'idle' | 'thinking' | 'writing'>('idle');
  const [err, setErr] = useState('');
  const [sample, setSample] = useState<SampleFn | null | undefined>(undefined);
  const ctl = useRef<AbortController | null>(null);
  const { notify, openSection } = useApp();
  useEffect(() => { let live = true; getSample().then((f) => live && setSample(() => f)); return () => { live = false; }; }, []);

  const linked = useMemo(() => pagesToRead(snap), [snap]);
  // Only the detailed notes read the books; the other kinds work from the campaign alone.
  useEffect(() => {
    if (kind !== 'notes' || !books.length) { setExcerpts([]); return; }
    let live = true;
    setReading(true);
    gatherExcerpts(snap, books).then((x) => live && setExcerpts(x), () => live && setExcerpts([])).finally(() => live && setReading(false));
    return () => { live = false; };
  }, [kind, snap, books]);
  const prompt = useMemo(() => prepPrompt(kind, campaignBrief(snap), extra, kind === 'notes' ? excerptBlock(excerpts) : ''), [kind, snap, extra, excerpts]);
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
    const title = kind === 'notes' ? `Session ${campaign.currentSessionNumber} running notes` : kind === 'plan' ? `Session ${campaign.currentSessionNumber} plan` : kind === 'recap' ? `Recap before session ${campaign.currentSessionNumber}` : kind === 'npcs' ? `NPC voices for session ${campaign.currentSessionNumber}` : (extra.trim().slice(0, 60) || 'Prep notes');
    const n = await create('notes', { campaignId: campaign.id, title, body: answer });
    notify('Saved to Notes');
    openSection('notes', n.id);
  };

  return (
    <section className="card claude-prep">
      <h2>Detailed notes</h2>
      <div className="prep-kinds">
        {PREP_KINDS.map((k) => <button key={k.key} className={kind === k.key ? 'active' : ''} onClick={() => setKind(k.key)} data-tip={k.hint}>{k.label}</button>)}
      </div>
      <p className="small muted">{label.hint} It reads your party, quests, NPCs, places, world entries and recent sessions{kind === 'notes' ? ', plus the source pages below' : ''}.</p>
      {kind === 'notes' && (
        <div className="notes-pages">
          {!books.length && <p className="small warn">No source books in this campaign yet. Add your PDF under Source books and the notes will be built from its pages.</p>}
          {books.length > 0 && excerpts.length === 0 && <p className="small muted">{reading ? 'Finding the right pages…' : 'No pages found for where the party is.'}{linked.length === 0 ? ' (Tip: link pages to places and quests with "Find in book".)' : ''}</p>}
          {excerpts.length > 0 && <div className="row wrap"><span className="small muted">Reading {excerpts.length} page{excerpts.length === 1 ? '' : 's'}:</span>{excerpts.map((e) => <button key={e.doc + e.page} className="page-chip-mini" onClick={() => showSource({ doc: e.doc, page: e.page })} data-tip={`For ${e.why}`}>p.{e.page}</button>)}</div>}
        </div>
      )}
      <textarea rows={2} value={extra} onChange={(e) => setExtra(e.target.value)}
        placeholder={kind === 'custom' ? 'What do you need? e.g. "A riddle for the crypt door that hints at Gragg\'s debt"' : 'Anything to steer it? e.g. "They\'ll reach the goblin cave; keep it to 3 hours"'} />
      <div className="row wrap">
        {sample && status === 'idle' && <Btn kind="primary" onClick={ask} disabled={(kind === 'custom' && !extra.trim()) || reading}>{kind === 'notes' ? 'Write the notes' : 'Write it'}</Btn>}
        {status !== 'idle' && <Btn onClick={() => ctl.current?.abort()}>Stop</Btn>}
        <Btn onClick={async () => notify((await copyText(prompt)) ? 'Copied. Paste it into your AI chat.' : 'Copy was blocked. Use Download instead.')} title="Copies the request with your campaign brief and source pages"><Icon name="note" size={16} /> Copy request</Btn>
        <Btn kind="ghost" onClick={() => saveFile(`${campaign.name.replace(/[^\w-]+/g, '_')}-brief.md`, prompt, 'text/markdown').catch(() => undefined)}>Download brief</Btn>
      </div>
      {sample === null && <p className="small muted">Writing right here needs the hosted version of the app. Otherwise, copy the request into your AI chat; it carries your whole campaign brief{kind === 'notes' ? ' and the source pages' : ''}.</p>}
      {status === 'thinking' && <p className="thinking">Reading your campaign{kind === 'notes' && excerpts.length ? ' and the source pages' : ''}…</p>}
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
