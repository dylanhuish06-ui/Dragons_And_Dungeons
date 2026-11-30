// A tiny, safe markdown renderer for Claude's answers: headings, lists, bold/italic, paragraphs.
// Text only ever becomes React text nodes, never HTML.
import type { ReactNode } from 'react';

function inline(s: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*([^*]+)\*\*|\*([^*]+)\*|_([^_]+)_)/g;
  let last = 0, i = 0;
  for (const m of s.matchAll(re)) {
    if (m.index! > last) out.push(s.slice(last, m.index));
    if (m[2]) out.push(<b key={`${key}-${i++}`}>{m[2]}</b>);
    else out.push(<i key={`${key}-${i++}`}>{m[3] ?? m[4]}</i>);
    last = m.index! + m[0].length;
  }
  out.push(s.slice(last));
  return out;
}

export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    const items = list.items.map((it, j) => <li key={j}>{inline(it, `li${blocks.length}-${j}`)}</li>);
    blocks.push(list.ordered ? <ol key={blocks.length}>{items}</ol> : <ul key={blocks.length}>{items}</ul>);
    list = null;
  };
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    const ul = /^\s*[-*•]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (h) { flush(); const lvl = h[1].length; const k = blocks.length; blocks.push(lvl <= 1 ? <h2 key={k}>{inline(h[2], `h${k}`)}</h2> : lvl === 2 ? <h3 key={k}>{inline(h[2], `h${k}`)}</h3> : <h4 key={k}>{inline(h[2], `h${k}`)}</h4>); }
    else if (ul || ol) { const ordered = !!ol; if (!list || list.ordered !== ordered) { flush(); list = { ordered, items: [] }; } list.items.push((ul ?? ol)![1]); }
    else if (!line.trim()) flush();
    else if (/^-{3,}$/.test(line.trim())) { flush(); blocks.push(<hr key={blocks.length} />); }
    else { flush(); const k = blocks.length; blocks.push(<p key={k}>{inline(line, `p${k}`)}</p>); }
  }
  flush();
  return <div className="md">{blocks}</div>;
}
