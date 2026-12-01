import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { segments, mentionToken, MENTION_TABLE, type MentionType } from '../data/mentions';
import { titleOf, TYPE_OF_TABLE, type Snapshot } from '../data/campaignData';
import type { TableName } from '../data/types';
import { useApp } from '../store';

export function Btn(p: { children: ReactNode; onClick?: () => void; kind?: 'primary' | 'danger' | 'ghost' | 'default'; small?: boolean; title?: string; tip?: string; disabled?: boolean; active?: boolean; type?: 'button' | 'submit' }) {
  const cls = ['btn', p.kind && p.kind !== 'default' ? `btn-${p.kind}` : '', p.small ? 'btn-sm' : '', p.active ? 'active' : ''].join(' ');
  return <button type={p.type ?? 'button'} className={cls} onClick={p.onClick} data-tip={p.tip ?? p.title} disabled={p.disabled}>{p.children}</button>;
}

export function ConfirmBtn(p: { children: ReactNode; onConfirm: () => void; small?: boolean; label?: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 3000); return () => clearTimeout(t); }, [armed]);
  return <Btn kind="danger" small={p.small} onClick={() => (armed ? (setArmed(false), p.onConfirm()) : setArmed(true))}>{armed ? (p.label ?? 'Tap again to confirm') : p.children}</Btn>;
}

export function Field(p: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={'field' + (p.wide ? ' field-wide' : '')}><span>{p.label}</span>{p.children}</label>;
}

/** Text input that saves on blur/enter, so typing doesn't write on every keystroke. */
export function TextInput(p: { value: string; onSave: (v: string) => void; placeholder?: string; autoFocus?: boolean }) {
  const [v, setV] = useState(p.value);
  useEffect(() => setV(p.value), [p.value]);
  return <input value={v} placeholder={p.placeholder} autoFocus={p.autoFocus} onChange={(e) => setV(e.target.value)} onBlur={() => v !== p.value && p.onSave(v)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />;
}

export function NumInput(p: { value: number | null; onSave: (v: number) => void; min?: number; max?: number; step?: number; width?: number }) {
  const [v, setV] = useState(p.value === null ? '' : String(p.value));
  useEffect(() => setV(p.value === null ? '' : String(p.value)), [p.value]);
  const commit = () => { const n = Number(v); if (v !== '' && !Number.isNaN(n) && n !== p.value) p.onSave(n); };
  return <input type="number" inputMode="numeric" value={v} min={p.min} max={p.max} step={p.step} style={p.width ? { width: p.width } : undefined} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />;
}

export function Select<T extends string>(p: { value: T; options: readonly (T | { value: T; label: string })[]; onChange: (v: T) => void }) {
  return (
    <select value={p.value} onChange={(e) => p.onChange(e.target.value as T)}>
      {p.options.map((o) => typeof o === 'string' ? <option key={o} value={o}>{o || '—'}</option> : <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export function Toggle(p: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  return <label className="toggle"><input type="checkbox" checked={p.value} onChange={(e) => p.onChange(e.target.checked)} /> {p.label}</label>;
}

/** Picks a record from a table in the snapshot. */
export function RefSelect(p: { snap: Snapshot; table: TableName; value: string; onChange: (id: string) => void; empty?: string }) {
  const rows = (p.snap[p.table] as unknown as Record<string, unknown>[]).map((r) => ({ value: String(r.id), label: titleOf(p.table, r) })).sort((a, b) => a.label.localeCompare(b.label));
  return <Select value={p.value} options={[{ value: '', label: p.empty ?? '— none —' }, ...rows]} onChange={p.onChange} />;
}

/** Renders text with clickable mention chips. */
export function MentionText(p: { text: string; empty?: string }) {
  const openDrawer = useApp((s) => s.openDrawer);
  if (!p.text?.trim()) return <span className="muted">{p.empty ?? ''}</span>;
  return (
    <span className="mention-text">
      {segments(p.text).map((s, i) => 'text' in s
        ? <span key={i}>{s.text}</span>
        : <button key={i} className={`chip chip-${s.mention.type}`} data-glance={`${MENTION_TABLE[s.mention.type]}:${s.mention.id}`} onClick={() => openDrawer(MENTION_TABLE[s.mention.type], s.mention.id)}>{s.mention.name}</button>)}
    </span>
  );
}

interface Candidate { type: MentionType; id: string; name: string }

function candidates(snap: Snapshot): Candidate[] {
  const out: Candidate[] = [];
  for (const [table, type] of Object.entries(TYPE_OF_TABLE) as [TableName, MentionType][]) {
    for (const r of snap[table] as unknown as Record<string, unknown>[]) out.push({ type, id: String(r.id), name: titleOf(table, r) });
  }
  return out;
}

const TYPE_LABEL: Record<MentionType, string> = { pc: 'PC', npc: 'NPC', item: 'Item', location: 'Place', faction: 'Faction', quest: 'Quest', note: 'Note', session: 'Session', monster: 'Monster', lore: 'World' };

/** Textarea with @-mention picker; saves on blur. Shows a rendered preview when not focused. */
export function MentionArea(p: { snap: Snapshot; value: string; onSave: (v: string) => void; placeholder?: string; rows?: number }) {
  const [v, setV] = useState(p.value);
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const [hi, setHi] = useState(0);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (!editing) setV(p.value); }, [p.value, editing]);
  const all = useMemo(() => candidates(p.snap), [p.snap]);
  const matches = query === null ? [] : all.filter((c) => c.name.toLowerCase().includes(query.toLowerCase())).slice(0, 8);

  const onInput = (text: string) => {
    setV(text);
    const pos = ref.current?.selectionStart ?? text.length;
    const m = /(?:^|\s)@([^@\n\]]{0,30})$/.exec(text.slice(0, pos));
    setQuery(m ? m[1] : null);
    setHi(0);
  };
  const pick = (c: Candidate) => {
    const el = ref.current; if (!el) return;
    const pos = el.selectionStart;
    const before = v.slice(0, pos).replace(/@([^@\n\]]{0,30})$/, '');
    const ins = mentionToken(c) + ' ';
    const next = before + ins + v.slice(pos);
    setV(next); setQuery(null);
    requestAnimationFrame(() => { el.focus(); el.selectionStart = el.selectionEnd = before.length + ins.length; });
  };

  if (!editing) {
    return (
      <div className="mention-view" tabIndex={0} onClick={(e) => { if ((e.target as HTMLElement).closest('.chip')) return; setEditing(true); requestAnimationFrame(() => ref.current?.focus()); }}>
        {v.trim() ? <MentionText text={v} /> : <span className="muted">{p.placeholder ?? 'Tap to write. Type @ to link a person, place, item or quest.'}</span>}
      </div>
    );
  }
  return (
    <div className="mention-wrap">
      <textarea ref={ref} rows={p.rows ?? 4} value={v} placeholder={p.placeholder ?? 'Type @ to link'}
        onChange={(e) => onInput(e.target.value)}
        onBlur={() => setTimeout(() => { setEditing(false); setQuery(null); if (v !== p.value) p.onSave(v); }, 150)}
        onKeyDown={(e) => {
          if (!matches.length) return;
          if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => (h + 1) % matches.length); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => (h - 1 + matches.length) % matches.length); }
          if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(matches[hi]); }
          if (e.key === 'Escape') setQuery(null);
        }} />
      {matches.length > 0 && (
        <div className="mention-pop">
          {matches.map((c, i) => <button key={c.id} className={i === hi ? 'hi' : ''} onMouseDown={(e) => { e.preventDefault(); pick(c); }}><span className={`chip chip-${c.type}`}>{TYPE_LABEL[c.type]}</span> {c.name}</button>)}
        </div>
      )}
    </div>
  );
}

export function Modal(p: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && p.onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [p]);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && p.onClose()}>
      <div className={'modal' + (p.wide ? ' modal-wide' : '')}>
        <div className="modal-head"><h3>{p.title}</h3><button className="x" onClick={p.onClose} aria-label="Close">×</button></div>
        <div className="modal-body">{p.children}</div>
      </div>
    </div>
  );
}

export function Empty(p: { children: ReactNode }) { return <div className="empty">{p.children}</div>; }

type DownloadsNs = { save: (r: { filename: string; data: string | Blob }) => Promise<unknown> };
type ClaudeHost = { use: (name: string) => Promise<unknown> };

/** Saves a file. Inside a claude.ai artifact this goes through the downloads capability; elsewhere a normal download. */
export async function saveFile(filename: string, data: string | Blob, mime = 'application/json'): Promise<void> {
  const host = (window as unknown as { claude?: ClaudeHost }).claude;
  if (host?.use) {
    const ns = (await host.use('downloads').catch(() => null)) as DownloadsNs | null;
    if (ns) { await ns.save({ filename, data }); return; }
  }
  const blob = typeof data === 'string' ? new Blob([data], { type: mime }) : data;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export const downloadText = (filename: string, text: string, mime = 'application/json') => saveFile(filename, text, mime);

export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = accept;
    i.onchange = () => resolve(i.files?.[0] ?? null);
    i.click();
  });
}
